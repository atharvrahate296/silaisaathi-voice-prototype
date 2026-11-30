import { ArrowLeft, CalendarClock } from 'lucide-react';
import { TailoringOrder, UiLanguage } from '../types/order';
import { formatReadableDate, getTomorrowISO } from '../utils/dateResolver';

interface DueTomorrowViewProps {
  orders: TailoringOrder[];
  language: UiLanguage;
  onBack: () => void;
  onSelectOrder: (order: TailoringOrder) => void;
}

export function DueTomorrowView({
  orders,
  language,
  onBack,
  onSelectOrder,
}: DueTomorrowViewProps) {
  const isHindi = language === 'hi';
  const isMarathi = language === 'mr';
  const tomorrowISO = getTomorrowISO();
  const dueOrders = orders.filter((o) => o.deliveryDate === tomorrowISO);
  const totalBalanceDue = dueOrders.reduce((sum, o) => sum + (o.balance ?? 0), 0);

  return (
    <div className="main-content screen-enter">
      <div className="sheet-top">
        <button type="button" className="icon-text-btn" onClick={onBack}>
          <ArrowLeft size={16} />
          <span>{isMarathi ? 'मुख्यपृष्ठ' : isHindi ? 'होम' : 'Home'}</span>
        </button>
        <span className="count-badge">
          {isMarathi ? `${dueOrders.length} डिलिव्हरी` : isHindi ? `${dueOrders.length} डिलीवरी` : `${dueOrders.length} due`}
        </span>
      </div>

      <div className="hero-card" style={{ padding: '14px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700 }}>
          <CalendarClock size={20} color="#b84a1c" />
          <span>
            {isMarathi
              ? 'उद्याची डिलिव्हरी'
              : isHindi
                ? 'कल की डिलीवरी'
                : 'Due tomorrow'} — {formatReadableDate(tomorrowISO)}
          </span>
        </div>
        <div style={{ fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
          {dueOrders.length === 0
            ? isMarathi
              ? 'उद्यासाठी कोणताही ऑर्डर नोंदवलेला नाही.'
              : isHindi
                ? 'कल के लिए कोई ऑर्डर नहीं।'
                : 'No orders scheduled for tomorrow.'
            : isMarathi
              ? `${dueOrders.length} ऑर्डर नोंदवले • एकूण ₹${totalBalanceDue.toLocaleString('en-IN')} मिळवायचे`
              : isHindi
                ? `${dueOrders.length} ऑर्डर तयार • ₹${totalBalanceDue.toLocaleString('en-IN')} कुल बकाया वसूल करना है`
                : `${dueOrders.length} order(s) scheduled • ₹${totalBalanceDue.toLocaleString('en-IN')} total balance to collect`}
        </div>
      </div>

      <div className="orders-list">
        {dueOrders.map((order) => (
          <button
            key={order.id}
            type="button"
            className="order-card"
            onClick={() => onSelectOrder(order)}
          >
            <div className="order-card-top">
              <div>
                <div className="order-customer">{order.customerName}</div>
                <div className="order-garment">
                  {order.garmentType}
                  {order.designNotes ? ` • ${order.designNotes}` : ''}
                </div>
              </div>
              <span className="status-badge confirmed">{order.status}</span>
            </div>
            <div className="order-card-meta">
              <span>
                {order.measurements ||
                  (isMarathi
                    ? 'कोणतेही नाप नोंदवलेले नाहीत'
                    : isHindi
                      ? 'कोई नाप दर्ज नहीं'
                      : 'No measurements noted')}
              </span>
              {order.balance === null ? (
                <span className="balance-due">
                  {isMarathi ? 'एकूण शिल्लक' : isHindi ? 'कुल बकाया' : 'Total pending'}
                </span>
              ) : order.balance > 0 ? (
                <span className="balance-due">
                  ₹{order.balance.toLocaleString('en-IN')}{' '}
                  {isMarathi ? 'शिल्लक' : isHindi ? 'बकाया' : 'due'}
                </span>
              ) : (
                <span className="balance-paid">{isMarathi ? 'भरले' : isHindi ? 'चुकता' : 'Paid'}</span>
              )}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
