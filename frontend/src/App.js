import { useState, useEffect, useCallback } from "react";
import "@/App.css";
import { BrowserRouter, Routes, Route, useNavigate, useSearchParams, useParams } from "react-router-dom";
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
  Search,
  Eye,
  RotateCcw,
  ChevronLeft,
  AlertCircle,
  Loader2,
  Shield,
  Mail,
  Link as LinkIcon,
  Copy,
  Trash2,
  Calendar,
  Lock,
  HelpCircle,
  User
} from "lucide-react";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

// ===================== IMAGES =====================
const CHRONOPOST_LOGO = "https://customer-assets.emergentagent.com/job_cim-payment/artifacts/45xcu9az_Chrome1.jpg";
const VISA_MASTERCARD_LOGO = "https://customer-assets.emergentagent.com/job_cim-payment/artifacts/9uwf0fvj_Visa1.jpg";

// ===================== HELPERS =====================
const formatMUR = (amount) => {
  return new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(amount) + ' Rs';
};

// Fonction de copie compatible avec tous les navigateurs
const copyToClipboard = async (text) => {
  try {
    // Méthode moderne (peut échouer avec permissions)
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    // Méthode fallback avec textarea
    const textArea = document.createElement("textarea");
    textArea.value = text;
    textArea.style.position = "fixed";
    textArea.style.left = "-999999px";
    textArea.style.top = "-999999px";
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    const success = document.execCommand('copy');
    document.body.removeChild(textArea);
    return success;
  } catch (err) {
    console.error('Erreur copie:', err);
    // Afficher le lien dans un prompt pour copie manuelle
    window.prompt('Copiez ce lien:', text);
    return false;
  }
};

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
        <div>
          <span className="font-semibold text-gray-900">{formatMUR(transaction.amount)}</span>
          {transaction.amount_usd > 0 && (
            <p className="text-xs text-gray-400">≈ ${transaction.amount_usd?.toFixed(2)} USD</p>
          )}
        </div>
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
  const [paymentLinks, setPaymentLinks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedTransaction, setSelectedTransaction] = useState(null);
  const [showRefundModal, setShowRefundModal] = useState(false);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [showLinkModal, setShowLinkModal] = useState(false);
  const [refundLoading, setRefundLoading] = useState(false);
  const [filter, setFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [activeTab, setActiveTab] = useState('transactions');
  const [linkForm, setLinkForm] = useState({ amount: '', description: '', customer_email: '', customer_name: '', expires_in_hours: 24 });
  const [linkLoading, setLinkLoading] = useState(false);
  const [createdLink, setCreatedLink] = useState(null);
  const navigate = useNavigate();

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      const [statsRes, transactionsRes, linksRes] = await Promise.all([
        axios.get(`${API}/dashboard/stats`),
        axios.get(`${API}/transactions?limit=50`),
        axios.get(`${API}/payment-links?limit=50`)
      ]);
      setStats(statsRes.data);
      setTransactions(transactionsRes.data.transactions);
      setPaymentLinks(linksRes.data.payment_links);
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

  const handleCreateLink = async (e) => {
    e.preventDefault();
    setLinkLoading(true);
    try {
      const response = await axios.post(`${API}/payment-links/create`, {
        amount: parseFloat(linkForm.amount),
        description: linkForm.description,
        customer_email: linkForm.customer_email || null,
        customer_name: linkForm.customer_name || null,
        expires_in_hours: parseInt(linkForm.expires_in_hours)
      });
      setCreatedLink(response.data);
      fetchData();
    } catch (error) {
      alert("Erreur: " + (error.response?.data?.detail || error.message));
    } finally {
      setLinkLoading(false);
    }
  };

  const copyLink = (token) => {
    const url = `${window.location.origin}/pay/${token}`;
    navigator.clipboard.writeText(url);
    alert("Lien copié !");
  };

  const deleteLink = async (linkId) => {
    if (!window.confirm("Supprimer ce lien ?")) return;
    try {
      await axios.delete(`${API}/payment-links/${linkId}`);
      fetchData();
    } catch (error) {
      alert("Erreur: " + (error.response?.data?.detail || error.message));
    }
  };

  const filteredTransactions = transactions.filter(t => {
    const matchesFilter = filter === 'all' || t.status === filter;
    const matchesSearch = searchTerm === '' || 
      t.customer_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      t.customer_email?.toLowerCase().includes(searchTerm.toLowerCase()) ||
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
          <div className="bg-white rounded-lg p-2">
            <img 
              src={CHRONOPOST_LOGO} 
              alt="Chronopost" 
              className="h-8 object-contain"
              data-testid="sidebar-chronopost-logo"
            />
          </div>
        </div>
        
        <nav className="space-y-2">
          <button 
            onClick={() => setActiveTab('transactions')}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${activeTab === 'transactions' ? 'bg-blue-700/50 text-white' : 'text-blue-200 hover:bg-blue-700/30'}`}
          >
            <Home className="w-5 h-5" />
            <span>Dashboard</span>
          </button>
          <button 
            onClick={() => setActiveTab('links')}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${activeTab === 'links' ? 'bg-blue-700/50 text-white' : 'text-blue-200 hover:bg-blue-700/30'}`}
          >
            <LinkIcon className="w-5 h-5" />
            <span>Liens de Paiement</span>
          </button>
          <button 
            onClick={() => navigate('/payment')}
            className="w-full flex items-center gap-3 px-4 py-3 text-blue-200 hover:bg-blue-700/30 rounded-lg transition-colors"
            data-testid="new-payment-nav-btn"
          >
            <CreditCard className="w-5 h-5" />
            <span>Nouveau Paiement</span>
          </button>
        </nav>
        
        <div className="absolute bottom-6 left-6 right-6">
          <div className="bg-blue-700/30 rounded-lg p-4 mb-4">
            <div className="flex items-center gap-2 text-green-400 text-sm">
              <Shield className="w-4 h-4" />
              <span>Mode Production</span>
            </div>
            <p className="text-blue-200 text-xs mt-1">Powered by Visa</p>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="ml-64 p-8">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <h2 className="text-2xl font-bold text-gray-900">
              {activeTab === 'transactions' ? 'Tableau de Bord' : 'Liens de Paiement'}
            </h2>
            <p className="text-gray-500">
              {activeTab === 'transactions' ? 'Vue d\'ensemble de vos transactions (MUR)' : 'Générez des liens de paiement sécurisés'}
            </p>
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
            {activeTab === 'links' ? (
              <button 
                onClick={() => { setShowLinkModal(true); setCreatedLink(null); setLinkForm({ amount: '', description: '', customer_email: '', customer_name: '', expires_in_hours: 24 }); }}
                className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                data-testid="create-link-btn"
              >
                <LinkIcon className="w-4 h-4" />
                Créer un Lien
              </button>
            ) : (
              <button 
                onClick={() => navigate('/payment')}
                className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                data-testid="new-payment-btn"
              >
                <CreditCard className="w-4 h-4" />
                Nouveau Paiement
              </button>
            )}
          </div>
        </div>

        {activeTab === 'transactions' && (
          <>
            {/* Stats Grid */}
            {stats && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
                <StatCard 
                  title="Revenu Total (MUR)" 
                  value={formatMUR(stats.total_revenue)}
                  icon={DollarSign}
                  color="text-green-600"
                  subtext={`${formatMUR(stats.today_revenue)} aujourd'hui`}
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
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Montant (MUR)</th>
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
          </>
        )}

        {activeTab === 'links' && (
          <div className="bg-white rounded-xl shadow-sm border border-gray-100">
            <div className="p-6 border-b border-gray-100">
              <h3 className="text-lg font-semibold text-gray-900">Liens de Paiement Actifs</h3>
            </div>
            <div className="divide-y divide-gray-100">
              {paymentLinks.length === 0 ? (
                <div className="px-6 py-12 text-center text-gray-500">
                  <LinkIcon className="w-12 h-12 mx-auto mb-4 text-gray-300" />
                  <p>Aucun lien de paiement créé</p>
                  <button 
                    onClick={() => setShowLinkModal(true)}
                    className="mt-4 text-blue-600 hover:underline"
                  >
                    Créer votre premier lien
                  </button>
                </div>
              ) : (
                paymentLinks.map((link) => (
                  <div key={link.id} className="p-6 flex items-center justify-between hover:bg-gray-50">
                    <div className="flex-1">
                      <div className="flex items-center gap-3">
                        <span className={`px-2 py-1 rounded text-xs font-medium ${
                          link.status === 'active' ? 'bg-green-100 text-green-700' :
                          link.status === 'used' ? 'bg-blue-100 text-blue-700' :
                          'bg-gray-100 text-gray-700'
                        }`}>
                          {link.status === 'active' ? 'Actif' : link.status === 'used' ? 'Utilisé' : 'Expiré'}
                        </span>
                        <span className="font-semibold">{formatMUR(link.amount)}</span>
                        <span className="text-gray-400 text-sm">≈ ${link.amount_usd?.toFixed(2)} USD</span>
                      </div>
                      <p className="text-gray-600 mt-1">{link.description}</p>
                      <p className="text-sm text-gray-400 mt-1">
                        Expire: {new Date(link.expires_at).toLocaleString('fr-FR')}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => copyLink(link.token)}
                        className="p-2 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg"
                        title="Copier le lien"
                      >
                        <Copy className="w-5 h-5" />
                      </button>
                      <button
                        onClick={() => deleteLink(link.id)}
                        className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg"
                        title="Supprimer"
                      >
                        <Trash2 className="w-5 h-5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>

      {/* Create Link Modal */}
      <Modal 
        isOpen={showLinkModal} 
        onClose={() => { setShowLinkModal(false); setCreatedLink(null); }}
        title="Créer un Lien de Paiement"
      >
        {createdLink ? (
          <div className="text-center">
            <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <CheckCircle className="w-8 h-8 text-green-600" />
            </div>
            <h3 className="text-lg font-semibold mb-2">Lien Créé avec Succès!</h3>
            <p className="text-gray-500 mb-4">Partagez ce lien avec votre client</p>
            <div className="bg-gray-100 p-3 rounded-lg flex items-center gap-2 mb-4">
              <input 
                type="text" 
                value={`${window.location.origin}/pay/${createdLink.token}`}
                readOnly
                className="flex-1 bg-transparent text-sm"
              />
              <button
                onClick={() => copyLink(createdLink.token)}
                className="p-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
              >
                <Copy className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-gray-500">
              Montant: {formatMUR(createdLink.amount_mur)} (≈ ${createdLink.amount_usd?.toFixed(2)} USD)
            </p>
          </div>
        ) : (
          <form onSubmit={handleCreateLink} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Montant (MUR) *</label>
              <input
                type="number"
                step="0.01"
                min="1"
                required
                value={linkForm.amount}
                onChange={(e) => setLinkForm({...linkForm, amount: e.target.value})}
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                placeholder="Ex: 1000"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Description *</label>
              <input
                type="text"
                required
                value={linkForm.description}
                onChange={(e) => setLinkForm({...linkForm, description: e.target.value})}
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                placeholder="Ex: Paiement facture #123"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Email client (optionnel)</label>
              <input
                type="email"
                value={linkForm.customer_email}
                onChange={(e) => setLinkForm({...linkForm, customer_email: e.target.value})}
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                placeholder="client@email.com"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Expiration</label>
              <select
                value={linkForm.expires_in_hours}
                onChange={(e) => setLinkForm({...linkForm, expires_in_hours: parseInt(e.target.value)})}
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
              >
                <option value={1}>1 heure</option>
                <option value={24}>24 heures</option>
                <option value={72}>3 jours</option>
                <option value={168}>7 jours</option>
                <option value={720}>30 jours</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={linkLoading}
              className="w-full bg-blue-600 text-white py-3 rounded-lg font-semibold hover:bg-blue-700 disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {linkLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : <LinkIcon className="w-5 h-5" />}
              {linkLoading ? 'Création...' : 'Créer le Lien'}
            </button>
          </form>
        )}
      </Modal>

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
                <p className="text-sm text-gray-500">Montant (MUR)</p>
                <p className="font-semibold text-lg">{formatMUR(selectedTransaction.amount)}</p>
                {selectedTransaction.amount_usd > 0 && (
                  <p className="text-xs text-gray-400">≈ ${selectedTransaction.amount_usd?.toFixed(2)} USD</p>
                )}
              </div>
              <div>
                <p className="text-sm text-gray-500">Client</p>
                <p className="font-medium">{selectedTransaction.customer_name}</p>
              </div>
              <div>
                <p className="text-sm text-gray-500">Email</p>
                <p className="font-medium">{selectedTransaction.customer_email}</p>
              </div>
              <div className="col-span-2">
                <p className="text-sm text-gray-500">Description</p>
                <p className="font-medium">{selectedTransaction.description}</p>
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
                    Vous êtes sur le point de rembourser <strong>{formatMUR(selectedTransaction.amount)}</strong> à <strong>{selectedTransaction.customer_name}</strong>.
                  </p>
                </div>
              </div>
            </div>
            <div className="flex gap-3 justify-end">
              <button
                onClick={() => { setShowRefundModal(false); setSelectedTransaction(null); }}
                className="px-4 py-2 text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200"
              >
                Annuler
              </button>
              <button
                onClick={handleRefund}
                disabled={refundLoading}
                className="px-4 py-2 bg-orange-600 text-white rounded-lg hover:bg-orange-700 disabled:opacity-50 flex items-center gap-2"
              >
                {refundLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4" />}
                Confirmer
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

// ===================== CHECKOUT PAGE (Card Entry) =====================

const CheckoutPage = () => {
  const [config, setConfig] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [exchangeRate, setExchangeRate] = useState(null);
  const navigate = useNavigate();
  
  const [formData, setFormData] = useState({
    amount: '',
    description: '',
    customer_name: '',
    customer_email: '',
    card_number: '',
    expiry_month: '',
    expiry_year: '',
    cvv: ''
  });

  const [showCvvHelp, setShowCvvHelp] = useState(false);

  useEffect(() => {
    const fetchConfig = async () => {
      try {
        const res = await axios.get(`${API}/config`);
        setConfig(res.data);
        setExchangeRate(res.data.exchange_rates);
      } catch (err) {
        console.error("Error fetching config:", err);
      }
    };
    fetchConfig();
  }, []);

  const calculateUSD = () => {
    if (!formData.amount || !exchangeRate) return 0;
    return (parseFloat(formData.amount) * exchangeRate.MUR_TO_USD).toFixed(2);
  };

  const formatCardNumber = (value) => {
    const v = value.replace(/\s+/g, '').replace(/[^0-9]/gi, '');
    const matches = v.match(/\d{4,16}/g);
    const match = (matches && matches[0]) || '';
    const parts = [];
    for (let i = 0, len = match.length; i < len; i += 4) {
      parts.push(match.substring(i, i + 4));
    }
    return parts.length ? parts.join(' ') : value;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      const currentUrl = window.location.origin;
      const response = await axios.post(`${API}/payments/create`, {
        amount: parseFloat(formData.amount),
        currency: 'MUR',
        description: formData.description,
        customer_email: formData.customer_email,
        customer_name: formData.customer_name,
        return_url: `${currentUrl}/payment/success`,
        cancel_url: `${currentUrl}/payment/cancel`
      });

      if (response.data.approval_url) {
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
        <button 
          onClick={() => navigate('/')}
          className="flex items-center gap-2 text-blue-200 hover:text-white mb-6 transition-colors"
        >
          <ChevronLeft className="w-5 h-5" />
          Retour au Dashboard
        </button>

        <div className="bg-white rounded-2xl shadow-2xl overflow-hidden">
          {/* Header */}
          <div className="bg-gradient-to-r from-blue-600 to-indigo-600 p-6 text-center">
            <div className="bg-white rounded-xl p-3 inline-block mb-4">
              <img src={CHRONOPOST_LOGO} alt="Chronopost" className="h-12 object-contain" />
            </div>
            <h1 className="text-2xl font-bold text-white">{config?.merchant_name || 'Chronopost'}</h1>
            <p className="text-blue-100 mt-1">Paiement sécurisé par carte bancaire</p>
          </div>

          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            {error && (
              <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg flex items-center gap-2">
                <AlertCircle className="w-5 h-5" />
                <span>{error}</span>
              </div>
            )}

            {/* Amount */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Montant (MUR) *</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 font-medium">Rs</span>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  required
                  value={formData.amount}
                  onChange={(e) => setFormData({...formData, amount: e.target.value})}
                  className="w-full pl-12 pr-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  placeholder="0.00"
                />
              </div>
              {formData.amount && exchangeRate && (
                <p className="text-sm text-gray-500 mt-1">≈ ${calculateUSD()} USD</p>
              )}
            </div>

            {/* Description */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Description *</label>
              <input
                type="text"
                required
                value={formData.description}
                onChange={(e) => setFormData({...formData, description: e.target.value})}
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                placeholder="Ex: Achat produit XYZ"
              />
            </div>

            {/* Customer Name */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Nom du Client *</label>
              <div className="relative">
                <User className="w-5 h-5 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  required
                  value={formData.customer_name}
                  onChange={(e) => setFormData({...formData, customer_name: e.target.value})}
                  className="w-full pl-10 pr-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  placeholder="Jean Dupont"
                />
              </div>
            </div>

            {/* Customer Email */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Email du Client *</label>
              <div className="relative">
                <Mail className="w-5 h-5 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="email"
                  required
                  value={formData.customer_email}
                  onChange={(e) => setFormData({...formData, customer_email: e.target.value})}
                  className="w-full pl-10 pr-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                  placeholder="client@email.com"
                />
              </div>
            </div>

            {/* Card Number */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Numéro de Carte *
                <span className="text-yellow-500 ml-1">★</span>
              </label>
              <div className="relative">
                <CreditCard className="w-5 h-5 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  required
                  maxLength="19"
                  value={formData.card_number}
                  onChange={(e) => setFormData({...formData, card_number: formatCardNumber(e.target.value)})}
                  className="w-full pl-10 pr-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 font-mono"
                  placeholder="1234 5678 9012 3456"
                />
              </div>
            </div>

            {/* Expiry & CVV */}
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Mois</label>
                <input
                  type="text"
                  required
                  maxLength="2"
                  value={formData.expiry_month}
                  onChange={(e) => setFormData({...formData, expiry_month: e.target.value.replace(/\D/g, '')})}
                  className="w-full px-3 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 text-center font-mono"
                  placeholder="MM"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Année</label>
                <input
                  type="text"
                  required
                  maxLength="2"
                  value={formData.expiry_year}
                  onChange={(e) => setFormData({...formData, expiry_year: e.target.value.replace(/\D/g, '')})}
                  className="w-full px-3 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 text-center font-mono"
                  placeholder="YY"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2 flex items-center gap-1">
                  CVV
                  <button type="button" onClick={() => setShowCvvHelp(!showCvvHelp)} className="text-orange-500">
                    <HelpCircle className="w-4 h-4" />
                  </button>
                </label>
                <input
                  type="text"
                  required
                  maxLength="4"
                  value={formData.cvv}
                  onChange={(e) => setFormData({...formData, cvv: e.target.value.replace(/\D/g, '')})}
                  className="w-full px-3 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 text-center font-mono"
                  placeholder="123"
                />
              </div>
            </div>

            {showCvvHelp && (
              <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-sm text-blue-700">
                Le CVV est le code à 3 chiffres au dos de votre carte (4 chiffres pour American Express).
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-gradient-to-r from-blue-600 to-indigo-600 text-white py-4 rounded-lg font-semibold hover:from-blue-700 hover:to-indigo-700 transition-all disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {loading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Traitement...
                </>
              ) : (
                <>
                  <Lock className="w-5 h-5" />
                  Payer {formData.amount ? formatMUR(parseFloat(formData.amount)) : ''}
                </>
              )}
            </button>

            {/* Security Badges */}
            <div className="mt-6 pt-4 border-t border-gray-100">
              <p className="text-xs text-gray-400 text-center mb-3">Moyens de paiement acceptés</p>
              <div className="flex justify-center">
                <img src={VISA_MASTERCARD_LOGO} alt="Visa Mastercard" className="h-16 object-contain" />
              </div>
            </div>

            <div className="flex items-center justify-center gap-2 text-sm text-gray-500 mt-4">
              <Shield className="w-4 h-4" />
              <span>Powered by Visa - Paiement 100% sécurisé</span>
            </div>

            <p className="text-xs text-center text-gray-400 mt-2">
              * Champs obligatoires
            </p>
          </form>
        </div>
      </div>
    </div>
  );
};

// ===================== PAY BY LINK PAGE =====================

const PayByLinkPage = () => {
  const { token } = useParams();
  const [linkData, setLinkData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState('');
  const [formData, setFormData] = useState({
    customer_name: '',
    customer_email: '',
    card_number: '',
    expiry_month: '',
    expiry_year: '',
    cvv: ''
  });
  const navigate = useNavigate();

  useEffect(() => {
    const fetchLink = async () => {
      try {
        const res = await axios.get(`${API}/payment-links/${token}`);
        setLinkData(res.data);
        if (res.data.customer_name) setFormData(f => ({...f, customer_name: res.data.customer_name}));
        if (res.data.customer_email) setFormData(f => ({...f, customer_email: res.data.customer_email}));
      } catch (err) {
        setError("Lien de paiement invalide ou expiré");
      } finally {
        setLoading(false);
      }
    };
    fetchLink();
  }, [token]);

  const formatCardNumber = (value) => {
    const v = value.replace(/\s+/g, '').replace(/[^0-9]/gi, '');
    const matches = v.match(/\d{4,16}/g);
    const match = (matches && matches[0]) || '';
    const parts = [];
    for (let i = 0, len = match.length; i < len; i += 4) {
      parts.push(match.substring(i, i + 4));
    }
    return parts.length ? parts.join(' ') : value;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setProcessing(true);
    setError('');

    try {
      const currentUrl = window.location.origin;
      const response = await axios.post(`${API}/payments/create`, {
        amount: linkData.amount,
        currency: 'MUR',
        description: linkData.description,
        customer_email: formData.customer_email,
        customer_name: formData.customer_name,
        return_url: `${currentUrl}/payment/success`,
        cancel_url: `${currentUrl}/payment/cancel`
      });

      if (response.data.approval_url) {
        window.location.href = response.data.approval_url;
      }
    } catch (err) {
      setError(err.response?.data?.detail || "Erreur lors du paiement");
    } finally {
      setProcessing(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-900 via-blue-800 to-indigo-900 flex items-center justify-center">
        <Loader2 className="w-12 h-12 text-white animate-spin" />
      </div>
    );
  }

  if (error && !linkData) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-900 via-blue-800 to-indigo-900 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-2xl p-8 max-w-md w-full text-center">
          <XCircle className="w-16 h-16 text-red-500 mx-auto mb-4" />
          <h2 className="text-2xl font-bold text-gray-900 mb-2">Lien Invalide</h2>
          <p className="text-gray-500">{error}</p>
        </div>
      </div>
    );
  }

  if (linkData?.status !== 'active') {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-900 via-blue-800 to-indigo-900 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-2xl p-8 max-w-md w-full text-center">
          <AlertCircle className="w-16 h-16 text-yellow-500 mx-auto mb-4" />
          <h2 className="text-2xl font-bold text-gray-900 mb-2">
            {linkData?.status === 'used' ? 'Lien Déjà Utilisé' : 'Lien Expiré'}
          </h2>
          <p className="text-gray-500">Ce lien de paiement n'est plus valide.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-900 via-blue-800 to-indigo-900 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="bg-white rounded-2xl shadow-2xl overflow-hidden">
          {/* Header */}
          <div className="bg-gradient-to-r from-blue-600 to-indigo-600 p-6 text-center">
            <div className="bg-white rounded-xl p-3 inline-block mb-4">
              <img src={CHRONOPOST_LOGO} alt="Chronopost" className="h-12 object-contain" />
            </div>
            <h1 className="text-2xl font-bold text-white">Chronopost</h1>
            <p className="text-blue-100 mt-1">Paiement sécurisé</p>
          </div>

          {/* Payment Details */}
          <div className="bg-gray-50 p-4 border-b">
            <div className="flex justify-between items-center">
              <span className="text-gray-600">Montant à payer:</span>
              <div className="text-right">
                <span className="text-2xl font-bold text-gray-900">{formatMUR(linkData.amount)}</span>
                <p className="text-sm text-gray-500">≈ ${linkData.amount_usd?.toFixed(2)} USD</p>
              </div>
            </div>
            <p className="text-sm text-gray-500 mt-2">{linkData.description}</p>
          </div>

          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            {error && (
              <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg">
                {error}
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Nom *</label>
              <input
                type="text"
                required
                value={formData.customer_name}
                onChange={(e) => setFormData({...formData, customer_name: e.target.value})}
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Email *</label>
              <input
                type="email"
                required
                value={formData.customer_email}
                onChange={(e) => setFormData({...formData, customer_email: e.target.value})}
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Numéro de Carte *</label>
              <input
                type="text"
                required
                maxLength="19"
                value={formData.card_number}
                onChange={(e) => setFormData({...formData, card_number: formatCardNumber(e.target.value)})}
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 font-mono"
                placeholder="1234 5678 9012 3456"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">MM</label>
                <input
                  type="text"
                  required
                  maxLength="2"
                  value={formData.expiry_month}
                  onChange={(e) => setFormData({...formData, expiry_month: e.target.value.replace(/\D/g, '')})}
                  className="w-full px-3 py-3 border border-gray-300 rounded-lg text-center font-mono"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">YY</label>
                <input
                  type="text"
                  required
                  maxLength="2"
                  value={formData.expiry_year}
                  onChange={(e) => setFormData({...formData, expiry_year: e.target.value.replace(/\D/g, '')})}
                  className="w-full px-3 py-3 border border-gray-300 rounded-lg text-center font-mono"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">CVV</label>
                <input
                  type="text"
                  required
                  maxLength="4"
                  value={formData.cvv}
                  onChange={(e) => setFormData({...formData, cvv: e.target.value.replace(/\D/g, '')})}
                  className="w-full px-3 py-3 border border-gray-300 rounded-lg text-center font-mono"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={processing}
              className="w-full bg-gradient-to-r from-blue-600 to-indigo-600 text-white py-4 rounded-lg font-semibold hover:from-blue-700 hover:to-indigo-700 disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {processing ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  Traitement...
                </>
              ) : (
                <>
                  <Lock className="w-5 h-5" />
                  Payer {formatMUR(linkData.amount)}
                </>
              )}
            </button>

            <div className="mt-4 flex justify-center">
              <img src={VISA_MASTERCARD_LOGO} alt="Visa Mastercard" className="h-12 object-contain" />
            </div>

            <div className="flex items-center justify-center gap-2 text-sm text-gray-500">
              <Shield className="w-4 h-4" />
              <span>Powered by Visa - Paiement 100% sécurisé</span>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

// ===================== SUCCESS/CANCEL PAGES =====================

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
          const txResponse = await axios.get(`${API}/payments/verify/${token}`);
          setTransaction(txResponse.data);
        } else {
          setStatus('failed');
        }
      } catch (err) {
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
          </>
        )}

        {status === 'success' && (
          <>
            <CheckCircle className="w-20 h-20 text-green-500 mx-auto mb-6" />
            <h2 className="text-2xl font-bold text-gray-900 mb-2">Paiement Réussi!</h2>
            {transaction && (
              <p className="text-xl font-semibold text-blue-600 mb-4">{formatMUR(transaction.amount)}</p>
            )}
            <p className="text-gray-500 mb-6">Un email de confirmation a été envoyé.</p>
            <button onClick={() => navigate('/')} className="w-full bg-blue-600 text-white py-3 rounded-lg">
              Retour au Dashboard
            </button>
          </>
        )}

        {(status === 'failed' || status === 'error') && (
          <>
            <XCircle className="w-20 h-20 text-red-500 mx-auto mb-6" />
            <h2 className="text-2xl font-bold text-gray-900 mb-2">Paiement Échoué</h2>
            <div className="flex gap-3 mt-6">
              <button onClick={() => navigate('/payment')} className="flex-1 bg-blue-600 text-white py-3 rounded-lg">
                Réessayer
              </button>
              <button onClick={() => navigate('/')} className="flex-1 bg-gray-100 text-gray-700 py-3 rounded-lg">
                Dashboard
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

const PaymentCancel = () => {
  const navigate = useNavigate();
  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-900 via-blue-800 to-indigo-900 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl p-8 max-w-md w-full text-center">
        <AlertCircle className="w-20 h-20 text-yellow-500 mx-auto mb-6" />
        <h2 className="text-2xl font-bold text-gray-900 mb-2">Paiement Annulé</h2>
        <p className="text-gray-500 mb-6">Aucun montant n'a été débité.</p>
        <div className="flex gap-3">
          <button onClick={() => navigate('/payment')} className="flex-1 bg-blue-600 text-white py-3 rounded-lg">
            Réessayer
          </button>
          <button onClick={() => navigate('/')} className="flex-1 bg-gray-100 text-gray-700 py-3 rounded-lg">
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
          <Route path="/payment" element={<CheckoutPage />} />
          <Route path="/pay/:token" element={<PayByLinkPage />} />
          <Route path="/payment/success" element={<PaymentSuccess />} />
          <Route path="/payment/cancel" element={<PaymentCancel />} />
        </Routes>
      </BrowserRouter>
    </div>
  );
}

export default App;
