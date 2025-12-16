from fastapi import FastAPI, APIRouter, HTTPException, BackgroundTasks
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field, ConfigDict, EmailStr
from typing import List, Optional
import uuid
from datetime import datetime, timezone, timedelta
import httpx
import smtplib
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
import json
import hashlib
import secrets

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ.get('DB_NAME', 'cim_payment_db')]

# PayPal Configuration
PAYPAL_CLIENT_ID = os.environ.get('PAYPAL_CLIENT_ID')
PAYPAL_CLIENT_SECRET = os.environ.get('PAYPAL_CLIENT_SECRET')
PAYPAL_MODE = os.environ.get('PAYPAL_MODE', 'live')
PAYPAL_API_BASE = "https://api-m.paypal.com" if PAYPAL_MODE == "live" else "https://api-m.sandbox.paypal.com"

# Currency Configuration - Mauritian Rupee
DEFAULT_CURRENCY = "MUR"
PAYMENT_LINK_SECRET = os.environ.get('PAYMENT_LINK_SECRET', secrets.token_hex(32))

# SMTP Configuration
SMTP_HOST = os.environ.get('SMTP_HOST', 'smtp.gmail.com')
SMTP_PORT = int(os.environ.get('SMTP_PORT', 587))
SMTP_USER = os.environ.get('SMTP_USER')
SMTP_PASSWORD = os.environ.get('SMTP_PASSWORD')
SMTP_FROM_EMAIL = os.environ.get('SMTP_FROM_EMAIL')
SMTP_FROM_NAME = os.environ.get('SMTP_FROM_NAME', 'Chronopost Payment')
ADMIN_REPORT_EMAIL = os.environ.get('ADMIN_REPORT_EMAIL')
MERCHANT_NAME = os.environ.get('MERCHANT_NAME', 'Chronopost')

# Create the main app
app = FastAPI(title="CIM Payment Portal", version="1.0.0")

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

# ===================== MODELS =====================

class PaymentCreate(BaseModel):
    amount: float = Field(..., gt=0, description="Montant du paiement en MUR")
    currency: str = Field(default="MUR", description="Devise (MUR par défaut)")
    description: str = Field(..., description="Description du paiement")
    customer_email: EmailStr = Field(..., description="Email du client")
    customer_name: str = Field(..., description="Nom du client")
    return_url: str = Field(..., description="URL de retour après paiement")
    cancel_url: str = Field(..., description="URL d'annulation")

class PaymentLinkCreate(BaseModel):
    amount: float = Field(..., gt=0, description="Montant en MUR")
    description: str = Field(..., description="Description du paiement")
    customer_email: Optional[EmailStr] = Field(None, description="Email du client (optionnel)")
    customer_name: Optional[str] = Field(None, description="Nom du client (optionnel)")
    expires_in_hours: int = Field(default=24, description="Expiration en heures")

class PaymentLink(BaseModel):
    model_config = ConfigDict(extra="ignore")
    
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    token: str = Field(default_factory=lambda: secrets.token_urlsafe(32))
    amount: float
    amount_usd: float = 0.0  # Montant converti en USD pour PayPal
    currency: str = "MUR"
    description: str
    customer_email: Optional[str] = None
    customer_name: Optional[str] = None
    status: str = "active"  # active, used, expired
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    expires_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc) + timedelta(hours=24))
    used_at: Optional[datetime] = None

class CurrencyConversion(BaseModel):
    from_currency: str
    to_currency: str
    amount: float
    converted_amount: float
    rate: float

class Transaction(BaseModel):
    model_config = ConfigDict(extra="ignore")
    
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    paypal_order_id: Optional[str] = None
    amount: float  # Montant en MUR
    amount_usd: float = 0.0  # Montant converti en USD pour PayPal
    currency: str = "MUR"
    description: str
    customer_email: str
    customer_name: str
    status: str = "pending"  # pending, completed, failed, refunded
    payment_method: str = "card"
    payment_link_id: Optional[str] = None
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    paypal_capture_id: Optional[str] = None
    error_message: Optional[str] = None

class RefundRequest(BaseModel):
    transaction_id: str
    amount: Optional[float] = None  # Si None, remboursement total
    reason: Optional[str] = None

class DashboardStats(BaseModel):
    total_transactions: int
    total_revenue: float
    successful_transactions: int
    failed_transactions: int
    pending_transactions: int
    refunded_transactions: int
    today_revenue: float
    today_transactions: int

# ===================== CURRENCY CONVERSION =====================

# Taux de conversion approximatifs (MUR = Roupie Mauricienne)
# En production, utiliser une API de taux en temps réel
EXCHANGE_RATES = {
    "MUR_TO_USD": 0.022,  # 1 MUR = 0.022 USD (environ)
    "MUR_TO_EUR": 0.020,  # 1 MUR = 0.020 EUR
    "USD_TO_MUR": 45.5,   # 1 USD = 45.5 MUR
    "EUR_TO_MUR": 50.0,   # 1 EUR = 50 MUR
}

async def get_exchange_rates():
    """Récupérer les taux de change en temps réel (avec fallback)"""
    try:
        async with httpx.AsyncClient() as client:
            # Utiliser une API gratuite pour les taux
            response = await client.get(
                "https://api.exchangerate-api.com/v4/latest/USD",
                timeout=5.0
            )
            if response.status_code == 200:
                data = response.json()
                mur_rate = data.get("rates", {}).get("MUR", 45.5)
                eur_rate = data.get("rates", {}).get("EUR", 0.92)
                return {
                    "USD_TO_MUR": mur_rate,
                    "MUR_TO_USD": 1 / mur_rate,
                    "EUR_TO_MUR": mur_rate / eur_rate,
                    "MUR_TO_EUR": eur_rate / mur_rate,
                }
    except Exception as e:
        logger.warning(f"Could not fetch exchange rates: {e}, using defaults")
    return EXCHANGE_RATES

async def convert_currency(amount: float, from_currency: str, to_currency: str) -> dict:
    """Convertir un montant d'une devise à une autre"""
    rates = await get_exchange_rates()
    
    if from_currency == to_currency:
        return {"amount": amount, "converted_amount": amount, "rate": 1.0}
    
    rate_key = f"{from_currency}_TO_{to_currency}"
    rate = rates.get(rate_key, 1.0)
    
    # Si pas de taux direct, passer par USD
    if rate_key not in rates:
        if from_currency == "MUR":
            rate = rates.get("MUR_TO_USD", 0.022)
            if to_currency == "EUR":
                rate = rates.get("MUR_TO_EUR", 0.020)
        elif to_currency == "MUR":
            rate = rates.get(f"{from_currency}_TO_MUR", 45.5)
    
    converted = round(amount * rate, 2)
    return {
        "amount": amount,
        "converted_amount": converted,
        "rate": rate,
        "from_currency": from_currency,
        "to_currency": to_currency
    }

# ===================== PAYPAL FUNCTIONS =====================

async def get_paypal_access_token() -> str:
    """Obtenir un token d'accès PayPal"""
    async with httpx.AsyncClient() as client:
        response = await client.post(
            f"{PAYPAL_API_BASE}/v1/oauth2/token",
            auth=(PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET),
            data={"grant_type": "client_credentials"},
            headers={"Content-Type": "application/x-www-form-urlencoded"}
        )
        if response.status_code != 200:
            logger.error(f"PayPal auth error: {response.text}")
            raise HTTPException(status_code=500, detail="Erreur d'authentification PayPal")
        return response.json()["access_token"]

async def create_paypal_order(payment: PaymentCreate, transaction_id: str, amount_usd: float) -> dict:
    """Créer une commande PayPal pour paiement par carte (en USD)"""
    access_token = await get_paypal_access_token()
    
    # PayPal utilise USD pour le traitement
    order_data = {
        "intent": "CAPTURE",
        "purchase_units": [{
            "reference_id": transaction_id,
            "description": f"{payment.description} ({payment.amount:.2f} MUR)",
            "amount": {
                "currency_code": "USD",
                "value": f"{amount_usd:.2f}"
            }
        }],
        "payment_source": {
            "paypal": {
                "experience_context": {
                    "payment_method_preference": "IMMEDIATE_PAYMENT_REQUIRED",
                    "brand_name": MERCHANT_NAME,
                    "locale": "fr-FR",
                    "landing_page": "GUEST_CHECKOUT",
                    "user_action": "PAY_NOW",
                    "return_url": payment.return_url,
                    "cancel_url": payment.cancel_url
                }
            }
        }
    }
    
    async with httpx.AsyncClient() as client:
        response = await client.post(
            f"{PAYPAL_API_BASE}/v2/checkout/orders",
            headers={
                "Authorization": f"Bearer {access_token}",
                "Content-Type": "application/json",
                "Prefer": "return=representation"
            },
            json=order_data
        )
        
        if response.status_code not in [200, 201]:
            logger.error(f"PayPal order creation error: {response.text}")
            raise HTTPException(status_code=500, detail=f"Erreur création commande PayPal: {response.text}")
        
        return response.json()

async def capture_paypal_order(order_id: str) -> dict:
    """Capturer le paiement d'une commande PayPal"""
    access_token = await get_paypal_access_token()
    
    async with httpx.AsyncClient() as client:
        response = await client.post(
            f"{PAYPAL_API_BASE}/v2/checkout/orders/{order_id}/capture",
            headers={
                "Authorization": f"Bearer {access_token}",
                "Content-Type": "application/json"
            }
        )
        
        if response.status_code not in [200, 201]:
            logger.error(f"PayPal capture error: {response.text}")
            raise HTTPException(status_code=500, detail=f"Erreur capture paiement: {response.text}")
        
        return response.json()

async def refund_paypal_payment(capture_id: str, amount: Optional[float] = None, currency: str = "USD") -> dict:
    """Rembourser un paiement PayPal (en USD)"""
    access_token = await get_paypal_access_token()
    
    refund_data = {}
    if amount:
        refund_data["amount"] = {
            "value": f"{amount:.2f}",
            "currency_code": "USD"  # Toujours en USD pour PayPal
        }
    
    async with httpx.AsyncClient() as client:
        response = await client.post(
            f"{PAYPAL_API_BASE}/v2/payments/captures/{capture_id}/refund",
            headers={
                "Authorization": f"Bearer {access_token}",
                "Content-Type": "application/json"
            },
            json=refund_data if refund_data else None
        )
        
        if response.status_code not in [200, 201]:
            logger.error(f"PayPal refund error: {response.text}")
            raise HTTPException(status_code=500, detail=f"Erreur remboursement: {response.text}")
        
        return response.json()

# ===================== EMAIL FUNCTIONS =====================

def send_email(to_email: str, subject: str, html_content: str):
    """Envoyer un email via SMTP Gmail"""
    try:
        msg = MIMEMultipart('alternative')
        msg['Subject'] = subject
        msg['From'] = f"{SMTP_FROM_NAME} <{SMTP_FROM_EMAIL}>"
        msg['To'] = to_email
        
        html_part = MIMEText(html_content, 'html')
        msg.attach(html_part)
        
        with smtplib.SMTP(SMTP_HOST, SMTP_PORT) as server:
            server.starttls()
            server.login(SMTP_USER, SMTP_PASSWORD)
            server.sendmail(SMTP_FROM_EMAIL, to_email, msg.as_string())
        
        logger.info(f"Email envoyé à {to_email}")
        return True
    except Exception as e:
        logger.error(f"Erreur envoi email: {str(e)}")
        return False

def send_customer_notification(transaction: dict):
    """Envoyer notification au client"""
    status_text = {
        "completed": "✅ Paiement réussi",
        "failed": "❌ Paiement échoué",
        "refunded": "🔄 Remboursement effectué",
        "pending": "⏳ Paiement en attente"
    }.get(transaction['status'], transaction['status'])
    
    html_content = f"""
    <!DOCTYPE html>
    <html>
    <head>
        <style>
            body {{ font-family: Arial, sans-serif; margin: 0; padding: 20px; background: #f5f5f5; }}
            .container {{ max-width: 600px; margin: 0 auto; background: white; border-radius: 10px; padding: 30px; box-shadow: 0 2px 10px rgba(0,0,0,0.1); }}
            .header {{ text-align: center; border-bottom: 2px solid #0070ba; padding-bottom: 20px; margin-bottom: 20px; }}
            .logo {{ font-size: 28px; font-weight: bold; color: #0070ba; }}
            .status {{ font-size: 24px; margin: 20px 0; }}
            .details {{ background: #f8f9fa; padding: 20px; border-radius: 8px; margin: 20px 0; }}
            .detail-row {{ display: flex; justify-content: space-between; padding: 10px 0; border-bottom: 1px solid #eee; }}
            .detail-row:last-child {{ border-bottom: none; }}
            .amount {{ font-size: 32px; color: #0070ba; font-weight: bold; text-align: center; margin: 20px 0; }}
            .footer {{ text-align: center; color: #666; font-size: 12px; margin-top: 30px; }}
        </style>
    </head>
    <body>
        <div class="container">
            <div class="header">
                <div class="logo">{MERCHANT_NAME}</div>
                <p>Notification de transaction</p>
            </div>
            
            <div class="status">{status_text}</div>
            
            <div class="amount">{transaction['amount']:.2f} {transaction['currency']}</div>
            
            <div class="details">
                <div class="detail-row">
                    <span><strong>Référence:</strong></span>
                    <span>{transaction['id'][:8].upper()}</span>
                </div>
                <div class="detail-row">
                    <span><strong>Description:</strong></span>
                    <span>{transaction['description']}</span>
                </div>
                <div class="detail-row">
                    <span><strong>Date:</strong></span>
                    <span>{transaction.get('created_at', 'N/A')}</span>
                </div>
            </div>
            
            <div class="footer">
                <p>Merci de votre confiance.</p>
                <p>{MERCHANT_NAME} - Portail de Paiement Sécurisé</p>
            </div>
        </div>
    </body>
    </html>
    """
    
    subject = f"{MERCHANT_NAME} - {status_text} - Réf: {transaction['id'][:8].upper()}"
    send_email(transaction['customer_email'], subject, html_content)

def send_admin_report(transaction: dict):
    """Envoyer rapport à l'administrateur"""
    status_emoji = {
        "completed": "✅",
        "failed": "❌",
        "refunded": "🔄",
        "pending": "⏳"
    }.get(transaction['status'], "📋")
    
    html_content = f"""
    <!DOCTYPE html>
    <html>
    <head>
        <style>
            body {{ font-family: Arial, sans-serif; margin: 0; padding: 20px; background: #f5f5f5; }}
            .container {{ max-width: 600px; margin: 0 auto; background: white; border-radius: 10px; padding: 30px; }}
            .header {{ background: linear-gradient(135deg, #0070ba, #003087); color: white; padding: 20px; border-radius: 10px 10px 0 0; margin: -30px -30px 20px -30px; }}
            .badge {{ display: inline-block; padding: 5px 15px; border-radius: 20px; font-size: 14px; }}
            .badge-completed {{ background: #28a745; color: white; }}
            .badge-failed {{ background: #dc3545; color: white; }}
            .badge-pending {{ background: #ffc107; color: black; }}
            .badge-refunded {{ background: #6c757d; color: white; }}
            table {{ width: 100%; border-collapse: collapse; margin: 20px 0; }}
            th, td {{ padding: 12px; text-align: left; border-bottom: 1px solid #ddd; }}
            th {{ background: #f8f9fa; font-weight: bold; }}
            .amount {{ font-size: 28px; color: #0070ba; font-weight: bold; }}
        </style>
    </head>
    <body>
        <div class="container">
            <div class="header">
                <h2>{status_emoji} Rapport de Transaction</h2>
                <p>Nouvelle activité sur le portail de paiement</p>
            </div>
            
            <p class="amount">{transaction['amount']:.2f} {transaction['currency']}</p>
            
            <span class="badge badge-{transaction['status']}">{transaction['status'].upper()}</span>
            
            <table>
                <tr><th>ID Transaction</th><td>{transaction['id']}</td></tr>
                <tr><th>PayPal Order ID</th><td>{transaction.get('paypal_order_id', 'N/A')}</td></tr>
                <tr><th>Client</th><td>{transaction['customer_name']}</td></tr>
                <tr><th>Email Client</th><td>{transaction['customer_email']}</td></tr>
                <tr><th>Description</th><td>{transaction['description']}</td></tr>
                <tr><th>Méthode</th><td>{transaction.get('payment_method', 'card')}</td></tr>
                <tr><th>Date</th><td>{transaction.get('created_at', 'N/A')}</td></tr>
            </table>
            
            <p style="color: #666; font-size: 12px; text-align: center;">
                Ce rapport est généré automatiquement par le système de paiement {MERCHANT_NAME}
            </p>
        </div>
    </body>
    </html>
    """
    
    subject = f"[{MERCHANT_NAME}] {status_emoji} Transaction {transaction['status'].upper()} - {transaction['amount']:.2f} {transaction['currency']}"
    send_email(ADMIN_REPORT_EMAIL, subject, html_content)

# ===================== API ROUTES =====================

@api_router.get("/")
async def root():
    return {"message": "CIM Payment Portal API", "version": "1.0.0", "merchant": MERCHANT_NAME}

@api_router.get("/health")
async def health_check():
    return {"status": "healthy", "paypal_mode": PAYPAL_MODE}

# === PAYMENT ROUTES ===

@api_router.post("/payments/create")
async def create_payment(payment: PaymentCreate, background_tasks: BackgroundTasks):
    """Créer un nouveau paiement et obtenir le lien PayPal"""
    try:
        # Convertir MUR en USD pour PayPal
        conversion = await convert_currency(payment.amount, "MUR", "USD")
        amount_usd = conversion["converted_amount"]
        
        # Créer la transaction en base
        transaction_id = str(uuid.uuid4())
        transaction = Transaction(
            id=transaction_id,
            amount=payment.amount,
            amount_usd=amount_usd,
            currency="MUR",
            description=payment.description,
            customer_email=payment.customer_email,
            customer_name=payment.customer_name,
            status="pending"
        )
        
        # Créer la commande PayPal (en USD)
        paypal_order = await create_paypal_order(payment, transaction_id, amount_usd)
        transaction.paypal_order_id = paypal_order["id"]
        
        # Sauvegarder en base
        doc = transaction.model_dump()
        doc['created_at'] = doc['created_at'].isoformat()
        doc['updated_at'] = doc['updated_at'].isoformat()
        await db.transactions.insert_one(doc)
        
        # Trouver le lien d'approbation
        approval_url = None
        for link in paypal_order.get("links", []):
            if link["rel"] == "payer-action":
                approval_url = link["href"]
                break
            elif link["rel"] == "approve":
                approval_url = link["href"]
                break
        
        logger.info(f"Payment created: {transaction_id}, PayPal Order: {paypal_order['id']}, Amount: {payment.amount} MUR = {amount_usd} USD")
        
        return {
            "success": True,
            "transaction_id": transaction_id,
            "paypal_order_id": paypal_order["id"],
            "approval_url": approval_url,
            "status": "pending",
            "amount_mur": payment.amount,
            "amount_usd": amount_usd,
            "exchange_rate": conversion["rate"]
        }
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error creating payment: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.post("/payments/capture/{order_id}")
async def capture_payment(order_id: str, background_tasks: BackgroundTasks):
    """Capturer un paiement après approbation"""
    try:
        # Trouver la transaction
        transaction = await db.transactions.find_one({"paypal_order_id": order_id})
        if not transaction:
            raise HTTPException(status_code=404, detail="Transaction non trouvée")
        
        # Capturer le paiement
        capture_result = await capture_paypal_order(order_id)
        
        # Mettre à jour la transaction
        status = capture_result.get("status", "").upper()
        capture_id = None
        
        if status == "COMPLETED":
            # Extraire le capture ID
            purchases = capture_result.get("purchase_units", [])
            if purchases:
                captures = purchases[0].get("payments", {}).get("captures", [])
                if captures:
                    capture_id = captures[0].get("id")
            
            await db.transactions.update_one(
                {"paypal_order_id": order_id},
                {"$set": {
                    "status": "completed",
                    "paypal_capture_id": capture_id,
                    "updated_at": datetime.now(timezone.utc).isoformat()
                }}
            )
            
            # Récupérer la transaction mise à jour
            transaction = await db.transactions.find_one({"paypal_order_id": order_id})
            
            # Envoyer les notifications en arrière-plan
            background_tasks.add_task(send_customer_notification, transaction)
            background_tasks.add_task(send_admin_report, transaction)
            
            logger.info(f"Payment captured successfully: {order_id}")
            
            return {
                "success": True,
                "status": "completed",
                "transaction_id": transaction["id"],
                "capture_id": capture_id
            }
        else:
            await db.transactions.update_one(
                {"paypal_order_id": order_id},
                {"$set": {
                    "status": "failed",
                    "error_message": f"PayPal status: {status}",
                    "updated_at": datetime.now(timezone.utc).isoformat()
                }}
            )
            
            transaction = await db.transactions.find_one({"paypal_order_id": order_id})
            background_tasks.add_task(send_admin_report, transaction)
            
            return {
                "success": False,
                "status": "failed",
                "message": f"Paiement non complété: {status}"
            }
            
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error capturing payment: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/payments/verify/{order_id}")
async def verify_payment(order_id: str):
    """Vérifier le statut d'un paiement"""
    transaction = await db.transactions.find_one({"paypal_order_id": order_id}, {"_id": 0})
    if not transaction:
        raise HTTPException(status_code=404, detail="Transaction non trouvée")
    
    return {
        "transaction_id": transaction["id"],
        "status": transaction["status"],
        "amount": transaction["amount"],
        "currency": transaction["currency"]
    }

@api_router.post("/payments/refund")
async def refund_payment(refund_request: RefundRequest, background_tasks: BackgroundTasks):
    """Rembourser un paiement"""
    try:
        transaction = await db.transactions.find_one({"id": refund_request.transaction_id})
        if not transaction:
            raise HTTPException(status_code=404, detail="Transaction non trouvée")
        
        if transaction["status"] != "completed":
            raise HTTPException(status_code=400, detail="Seules les transactions complétées peuvent être remboursées")
        
        if not transaction.get("paypal_capture_id"):
            raise HTTPException(status_code=400, detail="Capture ID manquant")
        
        # Effectuer le remboursement
        refund_result = await refund_paypal_payment(
            transaction["paypal_capture_id"],
            refund_request.amount,
            transaction["currency"]
        )
        
        # Mettre à jour la transaction
        await db.transactions.update_one(
            {"id": refund_request.transaction_id},
            {"$set": {
                "status": "refunded",
                "updated_at": datetime.now(timezone.utc).isoformat()
            }}
        )
        
        transaction = await db.transactions.find_one({"id": refund_request.transaction_id})
        
        # Notifications
        background_tasks.add_task(send_customer_notification, transaction)
        background_tasks.add_task(send_admin_report, transaction)
        
        logger.info(f"Payment refunded: {refund_request.transaction_id}")
        
        return {
            "success": True,
            "status": "refunded",
            "refund_id": refund_result.get("id")
        }
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error refunding payment: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

# === TRANSACTION ROUTES ===

@api_router.get("/transactions")
async def get_transactions(
    status: Optional[str] = None,
    limit: int = 50,
    skip: int = 0
):
    """Récupérer la liste des transactions"""
    query = {}
    if status:
        query["status"] = status
    
    transactions = await db.transactions.find(query, {"_id": 0}).sort("created_at", -1).skip(skip).limit(limit).to_list(limit)
    total = await db.transactions.count_documents(query)
    
    return {
        "transactions": transactions,
        "total": total,
        "limit": limit,
        "skip": skip
    }

@api_router.get("/transactions/{transaction_id}")
async def get_transaction(transaction_id: str):
    """Récupérer une transaction spécifique"""
    transaction = await db.transactions.find_one({"id": transaction_id}, {"_id": 0})
    if not transaction:
        raise HTTPException(status_code=404, detail="Transaction non trouvée")
    return transaction

# === DASHBOARD ROUTES ===

@api_router.get("/dashboard/stats", response_model=DashboardStats)
async def get_dashboard_stats():
    """Récupérer les statistiques du dashboard"""
    
    # Stats globales
    total = await db.transactions.count_documents({})
    completed = await db.transactions.count_documents({"status": "completed"})
    failed = await db.transactions.count_documents({"status": "failed"})
    pending = await db.transactions.count_documents({"status": "pending"})
    refunded = await db.transactions.count_documents({"status": "refunded"})
    
    # Calcul du revenu total
    pipeline = [
        {"$match": {"status": "completed"}},
        {"$group": {"_id": None, "total": {"$sum": "$amount"}}}
    ]
    revenue_result = await db.transactions.aggregate(pipeline).to_list(1)
    total_revenue = revenue_result[0]["total"] if revenue_result else 0
    
    # Stats du jour
    today_start = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    today_query = {"created_at": {"$gte": today_start.isoformat()}}
    
    today_transactions = await db.transactions.count_documents(today_query)
    
    today_revenue_pipeline = [
        {"$match": {"status": "completed", "created_at": {"$gte": today_start.isoformat()}}},
        {"$group": {"_id": None, "total": {"$sum": "$amount"}}}
    ]
    today_revenue_result = await db.transactions.aggregate(today_revenue_pipeline).to_list(1)
    today_revenue = today_revenue_result[0]["total"] if today_revenue_result else 0
    
    return DashboardStats(
        total_transactions=total,
        total_revenue=total_revenue,
        successful_transactions=completed,
        failed_transactions=failed,
        pending_transactions=pending,
        refunded_transactions=refunded,
        today_revenue=today_revenue,
        today_transactions=today_transactions
    )

@api_router.get("/dashboard/chart-data")
async def get_chart_data(days: int = 7):
    """Récupérer les données pour les graphiques"""
    end_date = datetime.now(timezone.utc)
    start_date = end_date - timedelta(days=days)
    
    pipeline = [
        {"$match": {
            "created_at": {"$gte": start_date.isoformat()},
            "status": "completed"
        }},
        {"$addFields": {
            "date": {"$substr": ["$created_at", 0, 10]}
        }},
        {"$group": {
            "_id": "$date",
            "revenue": {"$sum": "$amount"},
            "count": {"$sum": 1}
        }},
        {"$sort": {"_id": 1}}
    ]
    
    results = await db.transactions.aggregate(pipeline).to_list(100)
    
    return {
        "labels": [r["_id"] for r in results],
        "revenue": [r["revenue"] for r in results],
        "transactions": [r["count"] for r in results]
    }

# === PAYMENT LINKS ROUTES ===

@api_router.post("/payment-links/create")
async def create_payment_link(link_data: PaymentLinkCreate):
    """Créer un lien de paiement sécurisé"""
    try:
        # Convertir MUR en USD
        conversion = await convert_currency(link_data.amount, "MUR", "USD")
        
        # Créer le lien
        payment_link = PaymentLink(
            amount=link_data.amount,
            amount_usd=conversion["converted_amount"],
            description=link_data.description,
            customer_email=link_data.customer_email,
            customer_name=link_data.customer_name,
            expires_at=datetime.now(timezone.utc) + timedelta(hours=link_data.expires_in_hours)
        )
        
        # Sauvegarder en base
        doc = payment_link.model_dump()
        doc['created_at'] = doc['created_at'].isoformat()
        doc['expires_at'] = doc['expires_at'].isoformat()
        if doc['used_at']:
            doc['used_at'] = doc['used_at'].isoformat()
        await db.payment_links.insert_one(doc)
        
        logger.info(f"Payment link created: {payment_link.id}, Token: {payment_link.token[:8]}...")
        
        return {
            "success": True,
            "link_id": payment_link.id,
            "token": payment_link.token,
            "amount_mur": payment_link.amount,
            "amount_usd": payment_link.amount_usd,
            "expires_at": doc['expires_at'],
            "payment_url": f"/pay/{payment_link.token}"
        }
        
    except Exception as e:
        logger.error(f"Error creating payment link: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.get("/payment-links")
async def get_payment_links(status: Optional[str] = None, limit: int = 50):
    """Récupérer la liste des liens de paiement"""
    query = {}
    if status:
        query["status"] = status
    
    links = await db.payment_links.find(query, {"_id": 0}).sort("created_at", -1).limit(limit).to_list(limit)
    return {"payment_links": links, "total": len(links)}

@api_router.get("/payment-links/{token}")
async def get_payment_link(token: str):
    """Récupérer un lien de paiement par token"""
    link = await db.payment_links.find_one({"token": token}, {"_id": 0})
    if not link:
        raise HTTPException(status_code=404, detail="Lien de paiement non trouvé")
    
    # Vérifier expiration
    expires_at = datetime.fromisoformat(link['expires_at'].replace('Z', '+00:00')) if isinstance(link['expires_at'], str) else link['expires_at']
    if expires_at < datetime.now(timezone.utc):
        await db.payment_links.update_one({"token": token}, {"$set": {"status": "expired"}})
        link["status"] = "expired"
    
    return link

@api_router.delete("/payment-links/{link_id}")
async def delete_payment_link(link_id: str):
    """Supprimer un lien de paiement"""
    result = await db.payment_links.delete_one({"id": link_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Lien non trouvé")
    return {"success": True, "message": "Lien supprimé"}

# === CURRENCY CONVERSION ROUTE ===

@api_router.get("/convert")
async def convert_amount(amount: float, from_currency: str = "MUR", to_currency: str = "USD"):
    """Convertir un montant entre devises"""
    result = await convert_currency(amount, from_currency.upper(), to_currency.upper())
    return result

@api_router.get("/exchange-rates")
async def get_rates():
    """Récupérer les taux de change actuels"""
    rates = await get_exchange_rates()
    return {
        "base": "USD",
        "rates": rates,
        "updated_at": datetime.now(timezone.utc).isoformat()
    }

# === CONFIG ROUTE ===

@api_router.get("/config")
async def get_config():
    """Récupérer la configuration publique"""
    rates = await get_exchange_rates()
    return {
        "merchant_name": MERCHANT_NAME,
        "paypal_client_id": PAYPAL_CLIENT_ID,
        "paypal_mode": PAYPAL_MODE,
        "currency": "MUR",
        "currency_symbol": "Rs",
        "currency_name": "Roupie Mauricienne",
        "exchange_rates": {
            "MUR_TO_USD": rates.get("MUR_TO_USD", 0.022),
            "USD_TO_MUR": rates.get("USD_TO_MUR", 45.5)
        }
    }

# Include the router in the main app
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
