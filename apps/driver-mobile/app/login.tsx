import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { loginDriver } from '../lib/api';

export default function LoginScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const signIn = async () => {
    setBusy(true);
    setError('');
    try {
      await loginDriver(email.trim(), password);
      router.replace('/wallet');
    } catch (loginError) {
      setError(loginError instanceof Error ? loginError.message : 'Could not sign in.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.screen}
    >
      <View style={styles.card}>
        <Text style={styles.eyebrow}>DRIVER ACCOUNT</Text>
        <Text style={styles.title}>Sign in to VoltCharge</Text>
        <Text style={styles.subtitle}>Access your wallet and charging network.</Text>
        <TextInput
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          placeholder="Email address"
          placeholderTextColor="#8a94a6"
          value={email}
          onChangeText={setEmail}
          style={styles.input}
        />
        <TextInput
          autoCapitalize="none"
          autoComplete="current-password"
          placeholder="Password"
          placeholderTextColor="#8a94a6"
          secureTextEntry
          value={password}
          onChangeText={setPassword}
          style={styles.input}
        />
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        <Pressable
          accessibilityRole="button"
          disabled={busy || !email.trim() || !password}
          onPress={() => void signIn()}
          style={({ pressed }) => [
            styles.button,
            (pressed || busy || !email.trim() || !password) && styles.buttonMuted,
          ]}
        >
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Sign in</Text>}
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: 'center', backgroundColor: '#f4f7f8', padding: 20 },
  card: { backgroundColor: '#fff', borderColor: '#e3e8ec', borderRadius: 18, borderWidth: 1, padding: 22, gap: 12 },
  eyebrow: { color: '#0d9488', fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  title: { color: '#172033', fontSize: 24, fontWeight: '800' },
  subtitle: { color: '#64748b', fontSize: 14, lineHeight: 20, marginBottom: 4 },
  input: { height: 48, borderColor: '#d8e0e5', borderRadius: 10, borderWidth: 1, color: '#172033', paddingHorizontal: 13 },
  error: { color: '#be123c', fontSize: 13, lineHeight: 19 },
  button: { height: 48, alignItems: 'center', backgroundColor: '#0d9488', borderRadius: 10, justifyContent: 'center', marginTop: 4 },
  buttonMuted: { opacity: 0.65 },
  buttonText: { color: '#fff', fontSize: 15, fontWeight: '700' },
});
