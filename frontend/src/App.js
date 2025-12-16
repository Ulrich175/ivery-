import { useState, useEffect, useCallback } from "react";
import "@/App.css";
import { BrowserRouter, Routes, Route, useNavigate, useSearchParams } from "react-router-dom";
import axios from "axios";
import { 
  CreditCard, 
  TrendingUp, 
  DollarSign, 
  CheckCircle, 
  XCircle, 
  Clock, 
  RefreshCw,
  Home,
  Receipt,
  Settings,
  LogOut,
  Search,
  Filter,
  Download,
  Eye,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
  Loader2,
  Shield,
  Mail
} from "lucide-react";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

// ===================== COMPONENTS =====================

const StatCard = ({ title, value, icon: Icon, color, subtext }) => (
  <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6 hover:shadow-md transition-shadow" data-testid={`stat-card-${title.toLowerCase().replace(/\s/g, '-')}`}>
    <div className="flex items-center justify-between">
      <div>
        <p className="text-sm text-gray-500 font-medium">{title}</p>
        <p className={`text-2xl font-bold mt-1 ${color}`}>{value}</p>
        {subtext && <p className="text-xs text-gray-400 mt-1">{subtext}</p>}
      </div>
      <div className={`p-3 rounded-full ${color.replace('text-', 'bg-').replace('600', '100')}`}>
        <Icon className={`w-6 h-6 ${color}`} />
      </div>
    </div>
  </div>
);

const TransactionRow = ({ transaction, onRefund, onView }) => {
  const statusConfig = {
    completed: { bg: "bg-green-100", text: "text-green-700", icon: CheckCircle, label: "Complété" },
    failed: { bg: "bg-red-100", text: "text-red-700", icon: XCircle, label: "Échoué" },
    pending: { bg: "bg-yellow-100", text: "text-yellow-700", icon: Clock, label: "En attente" },
    refunded: { bg: "bg-gray-100", text: "text-gray-700", icon: RotateCcw, label: "Remboursé" }
  };
  
  const status = statusConfig[transaction.status] || statusConfig.pending;
  const StatusIcon = status.icon;
  
  return (
    <tr className="hover:bg-gray-50 transition-colors" data-testid={`transaction-row-${transaction.id}`}>
      <td className="px-6 py-4 whitespace-nowrap">
        <span className="font-mono text-sm text-gray-600">{transaction.id.substring(0, 8).toUpperCase()}</span>
      </td>
      <td className="px-6 py-4 whitespace-nowrap">
        <div>
          <p className="font-medium text-gray-900">{transaction.customer_name}</p>
          <p className="text-sm text-gray-500">{transaction.customer_email}</p>
        </div>
      </td>
      <td className="px-6 py-4 whitespace-nowrap">
        <span className="font-semibold text-gray-900">{transaction.amount.toFixed(2)} {transaction.currency}</span>
      </td>
      <td className="px-6 py-4 whitespace-nowrap">
        <span className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium ${status.bg} ${status.text}`}>
          <StatusIcon className="w-3 h-3" />
          {status.label}
        </span>
      </td>
      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
        {new Date(transaction.created_at).toLocaleDateString('fr-FR', {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit'
        })}
      </td>
      <td className="px-6 py-4 whitespace-nowrap text-right">
        <div className="flex items-center gap-2 justify-end">
          <button 
            onClick={() => onView(transaction)}
            className="p-2 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
            title="Voir détails"
            data-testid={`view-btn-${transaction.id}`}
          >
            <Eye className="w-4 h-4" />
          </button>
          {transaction.status === 'completed' && (
            <button 
              onClick={() => onRefund(transaction)}
              className="p-2 text-gray-400 hover:text-orange-600 hover:bg-orange-50 rounded-lg transition-colors"
              title="Rembourser"
              data-testid={`refund-btn-${transaction.id}`}
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}
        </div>
      </td>
    </tr>
  );
};

const Modal = ({ isOpen, onClose, title, children }) => {
  if (!isOpen) return null;
  
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="fixed inset-0 bg-black/50" onClick={onClose}></div>
      <div className="relative bg-white rounded-2xl shadow-xl max-w-lg w-full mx-4 max-h-[90vh] overflow-auto" data-testid="modal">
        <div className="sticky top-0 bg-white border-b border-gray-100 px-6 py-4 flex items-center justify-between rounded-t-2xl">
          <h3 className="text-lg font-semibold text-gray-900">{title}</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-2xl">&times;</button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
};

// ===================== DASHBOARD PAGE =====================

const Dashboard = () => {
  const [stats, setStats] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedTransaction, setSelectedTransaction] = useState(null);
  const [showRefundModal, setShowRefundModal] = useState(false);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [refundLoading, setRefundLoading] = useState(false);
  const [filter, setFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [merchantName, setMerchantName] = useState('CIM Payment');
  const navigate = useNavigate();

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      const [statsRes, transactionsRes, configRes] = await Promise.all([
        axios.get(`${API}/dashboard/stats`),
        axios.get(`${API}/transactions?limit=50`),
        axios.get(`${API}/config`)
      ]);
      setStats(statsRes.data);
      setTransactions(transactionsRes.data.transactions);
      setMerchantName(configRes.data.merchant_name);
    } catch (error) {
      console.error("Error fetching data:", error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleRefund = async () => {
    if (!selectedTransaction) return;
    
    try {
      setRefundLoading(true);
      await axios.post(`${API}/payments/refund`, {
        transaction_id: selectedTransaction.id
      });
      setShowRefundModal(false);
      setSelectedTransaction(null);
      fetchData();
    } catch (error) {
      alert("Erreur lors du remboursement: " + (error.response?.data?.detail || error.message));
    } finally {
      setRefundLoading(false);
    }
  };

  const filteredTransactions = transactions.filter(t => {
    const matchesFilter = filter === 'all' || t.status === filter;
    const matchesSearch = searchTerm === '' || 
      t.customer_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      t.customer_email.toLowerCase().includes(searchTerm.toLowerCase()) ||
      t.id.toLowerCase().includes(searchTerm.toLowerCase());
    return matchesFilter && matchesSearch;
  });

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="w-12 h-12 text-blue-600 animate-spin mx-auto" />
          <p className="mt-4 text-gray-600">Chargement...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Sidebar */}
      <div className="fixed left-0 top-0 h-full w-64 bg-gradient-to-b from-blue-900 to-blue-800 text-white p-6">
        <div className="flex items-center gap-3 mb-10">
          <div className="w-10 h-10 bg-white rounded-lg flex items-center justify-center">
            <CreditCard className="w-6 h-6 text-blue-600" />
          </div>
          <div>
            <h1 className="font-bold text-lg">{merchantName}</h1>
            <p className="text-blue-200 text-xs">Portail de Paiement</p>
          </div>
        </div>
        
        <nav className="space-y-2">
          <a href="#" className="flex items-center gap-3 px-4 py-3 bg-blue-700/50 rounded-lg text-white">
            <Home className="w-5 h-5" />
            <span>Dashboard</span>
          </a>
          <a href="#" className="flex items-center gap-3 px-4 py-3 text-blue-200 hover:bg-blue-700/30 rounded-lg transition-colors">
            <Receipt className="w-5 h-5" />
            <span>Transactions</span>
          </a>
          <button 
            onClick={() => navigate('/payment')}
            className="w-full flex items-center gap-3 px-4 py-3 text-blue-200 hover:bg-blue-700/30 rounded-lg transition-colors"
            data-testid="new-payment-nav-btn"
          >
            <CreditCard className="w-5 h-5" />
            <span>Nouveau Paiement</span>
          </button>
          <a href="#" className="flex items-center gap-3 px-4 py-3 text-blue-200 hover:bg-blue-700/30 rounded-lg transition-colors">
            <Settings className="w-5 h-5" />
            <span>Paramètres</span>
          </a>
        </nav>
        
        <div className="absolute bottom-6 left-6 right-6">
          <div className="bg-blue-700/30 rounded-lg p-4 mb-4">
            <div className="flex items-center gap-2 text-green-400 text-sm">
              <Shield className="w-4 h-4" />
              <span>Mode Production</span>
            </div>
            <p className="text-blue-200 text-xs mt-1">PayPal Live actif</p>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="ml-64 p-8">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <h2 className="text-2xl font-bold text-gray-900">Tableau de Bord</h2>
            <p className="text-gray-500">Vue d'ensemble de vos transactions</p>
          </div>
          <div className="flex items-center gap-3">
            <button 
              onClick={fetchData}
              className="flex items-center gap-2 px-4 py-2 text-gray-600 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors"
              data-testid="refresh-btn"
            >
              <RefreshCw className="w-4 h-4" />
              Actualiser
            </button>
            <button 
              onClick={() => navigate('/payment')}
              className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
              data-testid="new-payment-btn"
            >
              <CreditCard className="w-4 h-4" />
              Nouveau Paiement
            </button>
          </div>
        </div>

        {/* Stats Grid */}
        {stats && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
            <StatCard 
              title="Revenu Total" 
              value={`${stats.total_revenue.toFixed(2)} €`}
              icon={DollarSign}
              color="text-green-600"
              subtext={`${stats.today_revenue.toFixed(2)} € aujourd'hui`}
            />
            <StatCard 
              title="Transactions Réussies" 
              value={stats.successful_transactions}
              icon={CheckCircle}
              color="text-blue-600"
              subtext={`${stats.today_transactions} aujourd'hui`}
            />
            <StatCard 
              title="En Attente" 
              value={stats.pending_transactions}
              icon={Clock}
              color="text-yellow-600"
            />
            <StatCard 
              title="Échouées / Remboursées" 
              value={`${stats.failed_transactions} / ${stats.refunded_transactions}`}
              icon={XCircle}
              color="text-red-600"
            />
          </div>
        )}

        {/* Transactions Table */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-100">
          <div className="p-6 border-b border-gray-100">
            <div className="flex items-center justify-between flex-wrap gap-4">
              <h3 className="text-lg font-semibold text-gray-900">Transactions Récentes</h3>
              <div className="flex items-center gap-3">
                <div className="relative">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="text"
                    placeholder="Rechercher..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-10 pr-4 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    data-testid="search-input"
                  />
                </div>
                <select
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  className="px-4 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  data-testid="filter-select"
                >
                  <option value="all">Tous les statuts</option>
                  <option value="completed">Complétés</option>
                  <option value="pending">En attente</option>
                  <option value="failed">Échoués</option>
                  <option value="refunded">Remboursés</option>
                </select>
              </div>
            </div>
          </div>
          
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Référence</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Client</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Montant</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Statut</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Date</th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredTransactions.length === 0 ? (
                  <tr>
                    <td colSpan="6" className="px-6 py-12 text-center text-gray-500">
                      <Receipt className="w-12 h-12 mx-auto mb-4 text-gray-300" />
                      <p>Aucune transaction trouvée</p>
                    </td>
                  </tr>
                ) : (
                  filteredTransactions.map((transaction) => (
                    <TransactionRow
                      key={transaction.id}
                      transaction={transaction}
                      onRefund={(t) => { setSelectedTransaction(t); setShowRefundModal(true); }}
                      onView={(t) => { setSelectedTransaction(t); setShowDetailModal(true); }}
                    />
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Detail Modal */}
      <Modal 
        isOpen={showDetailModal} 
        onClose={() => { setShowDetailModal(false); setSelectedTransaction(null); }}
        title="Détails de la Transaction"
      >
        {selectedTransaction && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-sm text-gray-500">Référence</p>
                <p className="font-mono font-medium">{selectedTransaction.id.substring(0, 8).toUpperCase()}</p>
              </div>
              <div>
                <p className="text-sm text-gray-500">Montant</p>
                <p className="font-semibold text-lg">{selectedTransaction.amount.toFixed(2)} {selectedTransaction.currency}</p>
              </div>
              <div>
                <p className="text-sm text-gray-500">Client</p>
                <p className="font-medium">{selectedTransaction.customer_name}</p>
              </div>
              <div>
                <p className="text-sm text-gray-500">Email</p>
                <p className="font-medium">{selectedTransaction.customer_email}</p>
              </div>
              <div>
                <p className="text-sm text-gray-500">Description</p>
                <p className="font-medium">{selectedTransaction.description}</p>
              </div>
              <div>
                <p className="text-sm text-gray-500">Statut</p>
                <p className="font-medium capitalize">{selectedTransaction.status}</p>
              </div>
              <div className="col-span-2">
                <p className="text-sm text-gray-500">PayPal Order ID</p>
                <p className="font-mono text-sm">{selectedTransaction.paypal_order_id || 'N/A'}</p>
              </div>
              <div className="col-span-2">
                <p className="text-sm text-gray-500">Date de création</p>
                <p className="font-medium">{new Date(selectedTransaction.created_at).toLocaleString('fr-FR')}</p>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Refund Modal */}
      <Modal 
        isOpen={showRefundModal} 
        onClose={() => { setShowRefundModal(false); setSelectedTransaction(null); }}
        title="Confirmer le Remboursement"
      >
        {selectedTransaction && (
          <div>
            <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4 mb-6">
              <div className="flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-yellow-600 flex-shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium text-yellow-800">Attention</p>
                  <p className="text-sm text-yellow-700 mt-1">
                    Vous êtes sur le point de rembourser <strong>{selectedTransaction.amount.toFixed(2)} {selectedTransaction.currency}</strong> à <strong>{selectedTransaction.customer_name}</strong>. Cette action est irréversible.
                  </p>
                </div>
              </div>
            </div>
            <div className="flex gap-3 justify-end">
              <button
                onClick={() => { setShowRefundModal(false); setSelectedTransaction(null); }}
                className="px-4 py-2 text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 transition-colors"
                data-testid="cancel-refund-btn"
              >
                Annuler
              </button>
              <button
                onClick={handleRefund}
                disabled={refundLoading}
                className="px-4 py-2 bg-orange-600 text-white rounded-lg hover:bg-orange-700 transition-colors disabled:opacity-50 flex items-center gap-2"
                data-testid="confirm-refund-btn"
              >
                {refundLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4" />}
                {refundLoading ? 'Traitement...' : 'Confirmer le Remboursement'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

// ===================== IMAGES =====================
const CHRONOPOST_LOGO = "https://customer-assets.emergentagent.com/job_cim-payment/artifacts/45xcu9az_Chrome1.jpg";
const VISA_MASTERCARD_LOGO = "https://customer-assets.emergentagent.com/job_cim-payment/artifacts/9uwf0fvj_Visa1.jpg";

// ===================== PAYMENT PAGE =====================

const PaymentPage = () => {
  const [config, setConfig] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  
  const [formData, setFormData] = useState({
    amount: '',
    description: '',
    customer_name: '',
    customer_email: ''
  });

  useEffect(() => {
    const fetchConfig = async () => {
      try {
        const res = await axios.get(`${API}/config`);
        setConfig(res.data);
      } catch (err) {
        console.error("Error fetching config:", err);
      }
    };
    fetchConfig();
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      const currentUrl = window.location.origin;
      const response = await axios.post(`${API}/payments/create`, {
        amount: parseFloat(formData.amount),
        currency: 'EUR',
        description: formData.description,
        customer_email: formData.customer_email,
        customer_name: formData.customer_name,
        return_url: `${currentUrl}/payment/success`,
        cancel_url: `${currentUrl}/payment/cancel`
      });

      if (response.data.approval_url) {
        // Rediriger vers PayPal
        window.location.href = response.data.approval_url;
      } else {
        setError("Erreur: URL de paiement non reçue");
      }
    } catch (err) {
      setError(err.response?.data?.detail || "Une erreur s'est produite");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-900 via-blue-800 to-indigo-900 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        {/* Back Button */}
        <button 
          onClick={() => navigate('/')}
          className="flex items-center gap-2 text-blue-200 hover:text-white mb-6 transition-colors"
          data-testid="back-to-dashboard-btn"
        >
          <ChevronLeft className="w-5 h-5" />
          Retour au Dashboard
        </button>

        {/* Payment Card */}
        <div className="bg-white rounded-2xl shadow-2xl overflow-hidden">
          {/* Header with Chronopost Logo */}
          <div className="bg-gradient-to-r from-blue-600 to-indigo-600 p-6 text-center">
            <div className="bg-white rounded-xl p-3 inline-block mb-4">
              <img 
                src={CHRONOPOST_LOGO} 
                alt="Chronopost" 
                className="h-12 object-contain"
                data-testid="chronopost-logo"
              />
            </div>
            <h1 className="text-2xl font-bold text-white">{config?.merchant_name || 'Payment Portal'}</h1>
            <p className="text-blue-100 mt-1">Paiement sécurisé par carte bancaire</p>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="p-6 space-y-5">
            {error && (
              <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg flex items-center gap-2">
                <AlertCircle className="w-5 h-5 flex-shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Montant (EUR)
              </label>
              <div className="relative">
                <DollarSign className="w-5 h-5 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={formData.amount}
                  onChange={(e) => setFormData({...formData, amount: e.target.value})}
                  className="w-full pl-10 pr-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="0.00"
                  data-testid="amount-input"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Description
              </label>
              <input
                type="text"
                required
                value={formData.description}
                onChange={(e) => setFormData({...formData, description: e.target.value})}
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                placeholder="Ex: Achat produit XYZ"
                data-testid="description-input"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Nom du Client
              </label>
              <input
                type="text"
                required
                value={formData.customer_name}
                onChange={(e) => setFormData({...formData, customer_name: e.target.value})}
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                placeholder="Jean Dupont"
                data-testid="customer-name-input"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Email du Client
              </label>
              <div className="relative">
                <Mail className="w-5 h-5 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="email"
                  required
                  value={formData.customer_email}
                  onChange={(e) => setFormData({...formData, customer_email: e.target.value})}
                  className="w-full pl-10 pr-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  placeholder="client@email.com"
                  data-testid="customer-email-input"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-gradient-to-r from-blue-600 to-indigo-600 text-white py-4 rounded-lg font-semibold hover:from-blue-700 hover:to-indigo-700 transition-all disabled:opacity-50 flex items-center justify-center gap-2"
              data-testid="submit-payment-btn"
            >
              {loading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Traitement...
                </>
              ) : (
                <>
                  <Shield className="w-5 h-5" />
                  Procéder au Paiement
                </>
              )}
            </button>

            {/* Payment Security Badges */}
            <div className="mt-6 pt-4 border-t border-gray-100">
              <p className="text-xs text-gray-400 text-center mb-3">Moyens de paiement acceptés</p>
              <div className="flex justify-center">
                <img 
                  src={VISA_MASTERCARD_LOGO} 
                  alt="Visa Mastercard SecureCode" 
                  className="h-16 object-contain"
                  data-testid="visa-mastercard-logo"
                />
              </div>
            </div>

            <div className="flex items-center justify-center gap-2 text-sm text-gray-500 mt-4">
              <Shield className="w-4 h-4" />
              <span>Paiement 100% sécurisé</span>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

// ===================== PAYMENT SUCCESS PAGE =====================

const PaymentSuccess = () => {
  const [searchParams] = useSearchParams();
  const [status, setStatus] = useState('processing');
  const [transaction, setTransaction] = useState(null);
  const navigate = useNavigate();

  useEffect(() => {
    const capturePayment = async () => {
      const token = searchParams.get('token');
      if (!token) {
        setStatus('error');
        return;
      }

      try {
        const response = await axios.post(`${API}/payments/capture/${token}`);
        if (response.data.success) {
          setStatus('success');
          // Récupérer les détails de la transaction
          const txResponse = await axios.get(`${API}/payments/verify/${token}`);
          setTransaction(txResponse.data);
        } else {
          setStatus('failed');
        }
      } catch (err) {
        console.error("Capture error:", err);
        setStatus('error');
      }
    };

    capturePayment();
  }, [searchParams]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-900 via-blue-800 to-indigo-900 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl p-8 max-w-md w-full text-center">
        {status === 'processing' && (
          <>
            <Loader2 className="w-16 h-16 text-blue-600 animate-spin mx-auto mb-6" />
            <h2 className="text-2xl font-bold text-gray-900 mb-2">Traitement en cours...</h2>
            <p className="text-gray-500">Veuillez patienter pendant que nous finalisons votre paiement.</p>
          </>
        )}

        {status === 'success' && (
          <>
            <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-6">
              <CheckCircle className="w-10 h-10 text-green-600" />
            </div>
            <h2 className="text-2xl font-bold text-gray-900 mb-2">Paiement Réussi!</h2>
            <p className="text-gray-500 mb-6">Votre transaction a été complétée avec succès.</p>
            
            {transaction && (
              <div className="bg-gray-50 rounded-lg p-4 mb-6 text-left">
                <div className="flex justify-between py-2 border-b border-gray-200">
                  <span className="text-gray-500">Montant</span>
                  <span className="font-semibold">{transaction.amount?.toFixed(2)} {transaction.currency}</span>
                </div>
                <div className="flex justify-between py-2">
                  <span className="text-gray-500">Référence</span>
                  <span className="font-mono">{transaction.transaction_id?.substring(0, 8).toUpperCase()}</span>
                </div>
              </div>
            )}

            <p className="text-sm text-gray-500 mb-6">
              Un email de confirmation a été envoyé à votre adresse.
            </p>
            
            <button
              onClick={() => navigate('/')}
              className="w-full bg-blue-600 text-white py-3 rounded-lg font-semibold hover:bg-blue-700 transition-colors"
              data-testid="back-to-dashboard-success-btn"
            >
              Retour au Dashboard
            </button>
          </>
        )}

        {(status === 'failed' || status === 'error') && (
          <>
            <div className="w-20 h-20 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-6">
              <XCircle className="w-10 h-10 text-red-600" />
            </div>
            <h2 className="text-2xl font-bold text-gray-900 mb-2">Paiement Échoué</h2>
            <p className="text-gray-500 mb-6">
              {status === 'error' ? "Une erreur s'est produite lors du traitement." : "Le paiement n'a pas pu être complété."}
            </p>
            
            <div className="flex gap-3">
              <button
                onClick={() => navigate('/payment')}
                className="flex-1 bg-blue-600 text-white py-3 rounded-lg font-semibold hover:bg-blue-700 transition-colors"
                data-testid="retry-payment-btn"
              >
                Réessayer
              </button>
              <button
                onClick={() => navigate('/')}
                className="flex-1 bg-gray-100 text-gray-700 py-3 rounded-lg font-semibold hover:bg-gray-200 transition-colors"
                data-testid="back-to-dashboard-error-btn"
              >
                Dashboard
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

// ===================== PAYMENT CANCEL PAGE =====================

const PaymentCancel = () => {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-900 via-blue-800 to-indigo-900 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl p-8 max-w-md w-full text-center">
        <div className="w-20 h-20 bg-yellow-100 rounded-full flex items-center justify-center mx-auto mb-6">
          <AlertCircle className="w-10 h-10 text-yellow-600" />
        </div>
        <h2 className="text-2xl font-bold text-gray-900 mb-2">Paiement Annulé</h2>
        <p className="text-gray-500 mb-6">Vous avez annulé le paiement. Aucun montant n'a été débité.</p>
        
        <div className="flex gap-3">
          <button
            onClick={() => navigate('/payment')}
            className="flex-1 bg-blue-600 text-white py-3 rounded-lg font-semibold hover:bg-blue-700 transition-colors"
            data-testid="retry-payment-cancel-btn"
          >
            Réessayer
          </button>
          <button
            onClick={() => navigate('/')}
            className="flex-1 bg-gray-100 text-gray-700 py-3 rounded-lg font-semibold hover:bg-gray-200 transition-colors"
            data-testid="back-to-dashboard-cancel-btn"
          >
            Dashboard
          </button>
        </div>
      </div>
    </div>
  );
};

// ===================== MAIN APP =====================

function App() {
  return (
    <div className="App">
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/payment" element={<PaymentPage />} />
          <Route path="/payment/success" element={<PaymentSuccess />} />
          <Route path="/payment/cancel" element={<PaymentCancel />} />
        </Routes>
      </BrowserRouter>
    </div>
  );
}

export default App;
