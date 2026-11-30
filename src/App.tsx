import { useEffect, useState } from 'react';
import { DraftOrder, StorageMode, TailoringOrder, UiLanguage } from './types/order';
import { loadOrders, resetDemoOrders, saveOrder } from './services/orderRepository';
import { speakConfirmation } from './utils/speechService';
import { HomeView } from './components/HomeView';
import { VoiceCaptureSheet } from './components/VoiceCaptureSheet';
import { OrderReviewCard } from './components/OrderReviewCard';
import { DueTomorrowView } from './components/DueTomorrowView';

type ActiveScreen =
  | { name: 'home' }
  | { name: 'voice' }
  | { name: 'review'; draft: DraftOrder; isNew: boolean }
  | { name: 'due_tomorrow' };

const LANG_STORAGE_KEY = 'silaisaathi_lang_v1';

function getInitialLanguage(): UiLanguage {
  const saved = localStorage.getItem(LANG_STORAGE_KEY);
  return saved === 'hi' || saved === 'mr' ? saved : 'en';
}

export function App() {
  const [orders, setOrders] = useState<TailoringOrder[]>([]);
  const [storageMode, setStorageMode] = useState<StorageMode>('local');
  const [language, setLanguage] = useState<UiLanguage>(getInitialLanguage);
  const [speechEnabled, setSpeechEnabled] = useState(true);
  const [screen, setScreen] = useState<ActiveScreen>({ name: 'home' });
  const [toast, setToast] = useState<string | null>(null);

  const handleToggleLanguage = () => {
    setLanguage((prev) => {
      const next: UiLanguage = prev === 'en' ? 'hi' : prev === 'hi' ? 'mr' : 'en';
      localStorage.setItem(LANG_STORAGE_KEY, next);
      return next;
    });
  };

  useEffect(() => {
    void loadOrders().then(({ orders: loaded, mode }) => {
      setOrders(loaded);
      setStorageMode(mode);
    });
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((current) => (current === msg ? null : current));
    }, 4500);
  };

  const handleSaveOrder = async (draft: DraftOrder) => {
    const now = new Date().toISOString();
    const orderToSave: TailoringOrder = {
      id: draft.id ?? `ord-${Date.now().toString(36)}`,
      customerName: draft.customerName,
      phone: draft.phone,
      garmentType: draft.garmentType,
      designNotes: draft.designNotes,
      measurements: draft.measurements,
      deliveryDate: draft.deliveryDate,
      fittingDate: draft.fittingDate,
      totalAmount: draft.totalAmount,
      advancePaid: draft.advancePaid,
      balance: draft.balance,
      status: draft.status,
      missingFields: draft.missingFields,
      createdAt: draft.id
        ? orders.find((o) => o.id === draft.id)?.createdAt ?? now
        : now,
      updatedAt: now,
    };

    const { orders: updated, mode } = await saveOrder(orderToSave);
    setOrders(updated);
    setStorageMode(mode);
    setScreen({ name: 'home' });

    const balanceText =
      orderToSave.balance !== null
        ? language === 'mr'
          ? `शिल्लक ₹${orderToSave.balance}.`
          : language === 'hi'
            ? `बकाया ₹${orderToSave.balance}।`
            : `Balance ₹${orderToSave.balance}.`
        : '';
    const confirmMsg =
      language === 'mr'
        ? `${orderToSave.garmentType} ऑर्डर ${orderToSave.customerName}साठी सेव्ह झाला. ${balanceText}`
        : language === 'hi'
          ? `${orderToSave.customerName} का ${orderToSave.garmentType} ऑर्डर सेव हो गया। ${balanceText}`
          : `Saved ${orderToSave.garmentType} order for ${orderToSave.customerName}. ${balanceText}`;
    showToast(confirmMsg);
    speakConfirmation(
      confirmMsg,
      speechEnabled,
      language === 'hi' ? 'hi-IN' : language === 'mr' ? 'mr-IN' : 'en-IN'
    );
  };

  const handleResetDemo = async () => {
    const { orders: seeded, mode } = await resetDemoOrders();
    setOrders(seeded);
    setStorageMode(mode);
    setScreen({ name: 'home' });
    showToast('Demo orders reset to initial sample data.');
  };

  const openOrderForEdit = (order: TailoringOrder) => {
    setScreen({
      name: 'review',
      isNew: false,
      draft: {
        id: order.id,
        customerName: order.customerName,
        phone: order.phone,
        garmentType: order.garmentType,
        designNotes: order.designNotes,
        measurements: order.measurements,
        deliveryDate: order.deliveryDate,
        fittingDate: order.fittingDate,
        totalAmount: order.totalAmount,
        advancePaid: order.advancePaid,
        balance: order.balance,
        status: order.status,
        missingFields: order.missingFields,
      },
    });
  };

  return (
    <div className="app-shell">
      <div className="phone-frame">
        {screen.name === 'home' && (
          <HomeView
            orders={orders}
            storageMode={storageMode}
            language={language}
            speechEnabled={speechEnabled}
            toastMessage={toast}
            onStartVoiceOrder={() => setScreen({ name: 'voice' })}
            onAskDueTomorrow={() => setScreen({ name: 'due_tomorrow' })}
            onSelectOrder={openOrderForEdit}
            onResetDemo={() => void handleResetDemo()}
            onToggleLanguage={handleToggleLanguage}
            onToggleSpeech={() => setSpeechEnabled((s) => !s)}
          />
        )}

        {screen.name === 'voice' && (
          <VoiceCaptureSheet
            existingOrders={orders}
            language={language}
            onDraftReady={(draft) => setScreen({ name: 'review', draft, isNew: true })}
            onQueryDueTomorrow={() => setScreen({ name: 'due_tomorrow' })}
            onOpenExistingOrder={openOrderForEdit}
            onCancel={() => setScreen({ name: 'home' })}
            onAutoSwitchLanguage={(lang) => {
              setLanguage(lang);
              localStorage.setItem(LANG_STORAGE_KEY, lang);
            }}
          />
        )}

        {screen.name === 'review' && (
          <OrderReviewCard
            draft={screen.draft}
            isNew={screen.isNew}
            language={language}
            onSave={(finalOrder) => void handleSaveOrder(finalOrder)}
            onCancel={() => setScreen({ name: 'home' })}
          />
        )}

        {screen.name === 'due_tomorrow' && (
          <DueTomorrowView
            orders={orders}
            language={language}
            onBack={() => setScreen({ name: 'home' })}
            onSelectOrder={openOrderForEdit}
          />
        )}

        <footer className="footer-note">
          SilaiSaathi Round 2 Prototype • Fictional demo data •{' '}
          {storageMode === 'supabase'
            ? 'Synced via Supabase Postgres (session-scoped)'
            : 'Saved locally in browser storage (zero-key fallback)'}
        </footer>
      </div>
    </div>
  );
}

export default App;
