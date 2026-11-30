import { CalendarClock, Mic, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { StorageMode, TailoringOrder, UiLanguage } from '../types/order';
import { formatShortDate } from '../utils/dateResolver';

interface HomeViewProps {
  orders: TailoringOrder[];
  storageMode: StorageMode;
  language: UiLanguage;
  speechEnabled: boolean;
  toastMessage: string | null;
  onStartVoiceOrder: () => void;
  onAskDueTomorrow: () => void;
  onSelectOrder: (order: TailoringOrder) => void;
  onResetDemo: () => void;
  onToggleLanguage: () => void;
  onToggleSpeech: () => void;
}

export function HomeView({
  orders,
  storageMode,
  language,
  speechEnabled,
  toastMessage,
  onStartVoiceOrder,
  onAskDueTomorrow,
  onSelectOrder,
  onResetDemo,
  onToggleLanguage,
  onToggleSpeech,
}: HomeViewProps) {
  const isHindi = language === 'hi';
  const isMarathi = language === 'mr';

  return (
    <>
      <header className="app-header">
        <div className="brand-group">
          <h1 className="brand-title">SilaiSaathi</h1>
          <span className="brand-subtitle">
            {isMarathi
              ? 'दर्जी वॉइस साथी (प्रोटोटाइप)'
              : isHindi
                ? 'दर्ज़ी वॉइस साथी (प्रोटोटाइप)'
                : 'Voice order companion'}
          </span>
        </div>
        <div className="header-actions">
          <span
            className={`mode-pill ${storageMode === 'local' ? 'local' : ''}`}
            title={
              storageMode === 'supabase'
                ? 'Synced with Supabase Postgres'
                : 'Running locally with browser storage'
            }
          >
            {storageMode === 'supabase' ? 'Cloud Sync' : 'Local Mode'}
          </span>
          <button
            type="button"
            className="icon-text-btn"
            onClick={onToggleLanguage}
            aria-label="Toggle UI language"
          >
            {language === 'en' ? 'हिंदी' : language === 'hi' ? 'मराठी' : 'EN'}
          </button>
          <button
            type="button"
            className="icon-text-btn"
            onClick={onToggleSpeech}
            aria-label={speechEnabled ? 'Mute voice read-back' : 'Enable voice read-back'}
            title={speechEnabled ? 'Voice read-back ON' : 'Voice read-back OFF'}
          >
            {speechEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
          </button>
          <button
            type="button"
            className="icon-text-btn"
            onClick={onResetDemo}
            aria-label="Reset demo orders"
          >
            <RotateCcw size={14} />
            <span>{isMarathi ? 'रीसेट' : isHindi ? 'रीसेट' : 'Reset'}</span>
          </button>
        </div>
      </header>

      <main className="main-content screen-enter">
        {toastMessage && (
          <div className="toast-banner" role="status">
            <span>{toastMessage}</span>
          </div>
        )}

        <section className="hero-card" aria-label="Voice actions">
          <p className="hero-hint">
            {isMarathi
              ? 'नाप घेतल्यावर लगेच बोलून ऑर्डर नोंदवा — लिहावे लागणार नाही.'
              : isHindi
                ? 'ग्राहक का नाप लेने के तुरंत बाद बोलकर ऑर्डर दर्ज करें।'
                : 'Speak the order right after measuring — no typing needed.'}
          </p>

          <button type="button" className="primary-mic-btn" onClick={onStartVoiceOrder}>
            <Mic size={22} />
            <span>{isMarathi ? 'नवीन वॉइस ऑर्डर' : isHindi ? 'नया वॉइस ऑर्डर' : 'New voice order'}</span>
          </button>

          <button type="button" className="secondary-query-btn" onClick={onAskDueTomorrow}>
            <CalendarClock size={18} />
            <span>
              {isMarathi
                ? 'विचारा: "उद्या काय द्यायचे?"'
                : isHindi
                  ? 'पूछें: "कल क्या देना है?"'
                  : 'Ask: "What is due tomorrow?"'}
            </span>
          </button>
        </section>

        <section aria-label="Upcoming orders">
          <div className="section-header">
            <h2 className="section-title">
              {isMarathi ? 'आगामी ऑर्डर्स' : isHindi ? 'आगामी ऑर्डर' : 'Upcoming orders'}
            </h2>
            <span className="count-badge">{orders.length}</span>
          </div>

          <div className="orders-list" style={{ marginTop: '10px' }}>
            {orders.map((order, idx) => {
              const badgeClass =
                order.status === 'Needs details'
                  ? 'needs-details'
                  : order.status === 'In progress'
                    ? 'in-progress'
                    : 'confirmed';

              return (
                <button
                  key={order.id}
                  type="button"
                  className={`order-card card-${badgeClass}`}
                  style={{ animationDelay: `${idx * 45}ms` }}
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
                    <span className={`status-badge ${badgeClass}`}>{order.status}</span>
                  </div>

                  <div className="order-card-meta">
                    <span>
                      {isMarathi ? 'डिलिव्हरी: ' : isHindi ? 'डिलीवरी: ' : 'Due: '}
                      {formatShortDate(order.deliveryDate)}
                    </span>
                    {order.totalAmount !== null ? (
                      <span className={order.balance === 0 ? 'balance-paid' : 'balance-due'}>
                        Total ₹{order.totalAmount.toLocaleString('en-IN')}
                        {order.advancePaid > 0
                          ? ` • Adv ₹${order.advancePaid.toLocaleString('en-IN')}`
                          : ''}
                      </span>
                    ) : (
                      <span className="balance-due">
                        {order.advancePaid > 0
                          ? `Adv ₹${order.advancePaid.toLocaleString('en-IN')} • ${
                              isMarathi ? 'एकूण शिल्लक' : isHindi ? 'कुल बकाया' : 'Total pending'
                            }`
                          : isMarathi
                            ? 'एकूण शिल्लक'
                            : isHindi
                              ? 'कुल बकाया'
                              : 'Total pending'}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </main>
    </>
  );
}
