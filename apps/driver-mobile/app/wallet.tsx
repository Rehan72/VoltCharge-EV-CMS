import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import RazorpayCheckout from 'react-native-razorpay';
import {
  clearAccessToken,
  createWalletTopUpOrder,
  getAccessToken,
  getDriverWallets,
  getWalletTopUpStatus,
  verifyWalletTopUp,
  type DriverWallet,
} from '../lib/api';

function formatCurrency(amount: number, currency: string) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    maximumFractionDigits: 2,
  }).format(amount);
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export default function WalletScreen() {
  const [token, setToken] = useState<string | null>(null);
  const [wallet, setWallet] = useState<DriverWallet | null>(null);
  const [amount, setAmount] = useState('1000');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const loadWallet = useCallback(async () => {
    const savedToken = await getAccessToken();
    if (!savedToken) {
      router.replace('/login');
      return;
    }
    setToken(savedToken);
    const wallets = await getDriverWallets(savedToken);
    setWallet(wallets[0] || null);
  }, []);

  useEffect(() => {
    let active = true;
    void loadWallet()
      .catch((loadError) => {
        if (active) setError(loadError instanceof Error ? loadError.message : 'Could not load wallet.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loadWallet]);

  const checkPaymentStatus = async (walletId: string, paymentId: string, authToken: string) => {
    for (let attempt = 0; attempt < 15; attempt += 1) {
      await wait(2000);
      const result = await getWalletTopUpStatus(authToken, walletId, paymentId);
      if (result.status === 'Captured') {
        if (result.wallet) {
          setWallet((current) =>
            current ? { ...current, balance: result.wallet!.balance } : current
          );
        } else {
          await loadWallet();
        }
        setMessage('Payment confirmed. Your wallet has been updated.');
        return;
      }
      if (result.status === 'Failed') {
        throw new Error('Razorpay reports that the payment failed. No funds were added.');
      }
    }
    throw new Error('Payment is still being confirmed. Check your wallet again shortly.');
  };

  const topUp = async () => {
    if (!wallet || !token) return;
    const amountValue = Number(amount);
    if (!Number.isFinite(amountValue) || amountValue < 1 || amountValue > 100000) {
      setError('Enter an amount between ₹1 and ₹1,00,000.');
      return;
    }

    setBusy(true);
    setError('');
    setMessage('Creating a secure payment order…');
    try {
      const order = await createWalletTopUpOrder(token, wallet._id, amountValue);
      const result = await RazorpayCheckout.open({
        key: order.keyId,
        amount: order.amount,
        currency: order.currency,
        order_id: order.orderId,
        name: order.name,
        description: order.description,
        prefill: order.prefill,
        theme: { color: '#0d9488' },
      });

      setMessage('Verifying payment securely…');
      const verification = await verifyWalletTopUp(token, wallet._id, {
        paymentId: order.paymentId,
        orderId: result.razorpay_order_id,
        razorpayPaymentId: result.razorpay_payment_id,
        signature: result.razorpay_signature,
      });
      if (verification.status === 'Captured') {
        await loadWallet();
        setMessage('Payment confirmed. Your wallet has been updated.');
      } else {
        await checkPaymentStatus(wallet._id, order.paymentId, token);
      }
    } catch (paymentError) {
      setError(paymentError instanceof Error ? paymentError.message : 'Payment could not be completed.');
      setMessage('');
    } finally {
      setBusy(false);
    }
  };

  const signOut = async () => {
    await clearAccessToken();
    router.replace('/login');
  };

  if (loading) {
    return <View style={styles.center}><ActivityIndicator color="#0d9488" /></View>;
  }

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <View style={styles.header}>
        <View>
          <Text style={styles.eyebrow}>DRIVER WALLET</Text>
          <Text style={styles.title}>Your balance</Text>
        </View>
        <Pressable onPress={() => void signOut()} accessibilityRole="button">
          <Text style={styles.signOut}>Sign out</Text>
        </Pressable>
      </View>

      {wallet ? (
        <>
          <View style={styles.balanceCard}>
            <Text style={styles.balanceLabel}>Available balance</Text>
            <Text style={styles.balance}>{formatCurrency(wallet.balance, wallet.currency)}</Text>
            <Text style={styles.walletStatus}>{wallet.status} wallet</Text>
          </View>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Add funds securely</Text>
            <Text style={styles.subtitle}>
              Pay using UPI apps or QR, credit/debit cards, net banking, or supported wallets.
            </Text>
            <TextInput
              accessibilityLabel="Top-up amount in Indian rupees"
              keyboardType="decimal-pad"
              value={amount}
              onChangeText={(value) => {
                setAmount(value);
                setError('');
              }}
              style={styles.amountInput}
            />
            {message ? <Text accessibilityRole="text" style={styles.message}>{message}</Text> : null}
            {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
            <Pressable
              accessibilityRole="button"
              disabled={busy || wallet.status !== 'Active'}
              onPress={() => void topUp()}
              style={({ pressed }) => [
                styles.button,
                (pressed || busy || wallet.status !== 'Active') && styles.buttonMuted,
              ]}
            >
              {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Continue to secure checkout</Text>}
            </Pressable>
            <Text style={styles.securityNote}>Payments are verified by VoltCharge before funds are credited.</Text>
          </View>
        </>
      ) : (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>No driver wallet found</Text>
          <Text style={styles.subtitle}>Ask your network operator to link a wallet to your driver account.</Text>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#f4f7f8' },
  container: { flexGrow: 1, backgroundColor: '#f4f7f8', gap: 16, padding: 20 },
  header: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  eyebrow: { color: '#0d9488', fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  title: { color: '#172033', fontSize: 25, fontWeight: '800', marginTop: 3 },
  signOut: { color: '#0f766e', fontSize: 13, fontWeight: '700' },
  balanceCard: { backgroundColor: '#123d3a', borderRadius: 18, gap: 7, padding: 22 },
  balanceLabel: { color: '#b8d7d2', fontSize: 13 },
  balance: { color: '#fff', fontSize: 31, fontWeight: '800' },
  walletStatus: { color: '#91d9c8', fontSize: 12, fontWeight: '600' },
  card: { backgroundColor: '#fff', borderColor: '#e3e8ec', borderRadius: 16, borderWidth: 1, gap: 11, padding: 18 },
  cardTitle: { color: '#172033', fontSize: 18, fontWeight: '700' },
  subtitle: { color: '#64748b', fontSize: 13, lineHeight: 19 },
  amountInput: { height: 50, borderColor: '#d8e0e5', borderRadius: 10, borderWidth: 1, color: '#172033', fontSize: 18, fontWeight: '700', paddingHorizontal: 13 },
  message: { color: '#0f766e', fontSize: 12, lineHeight: 18 },
  error: { color: '#be123c', fontSize: 12, lineHeight: 18 },
  button: { minHeight: 48, alignItems: 'center', backgroundColor: '#0d9488', borderRadius: 10, justifyContent: 'center', paddingHorizontal: 12 },
  buttonMuted: { opacity: 0.65 },
  buttonText: { color: '#fff', fontSize: 14, fontWeight: '700', textAlign: 'center' },
  securityNote: { color: '#64748b', fontSize: 11, lineHeight: 16, textAlign: 'center' },
});
