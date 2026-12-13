import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Link } from 'expo-router';

export default function HomeScreen() {
  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.hero}>
        <Text style={styles.brand}>VoltCharge</Text>
        <Text style={styles.title}>Find a charge. Start faster.</Text>
        <Text style={styles.subtitle}>Discover nearby stations and manage live charging sessions.</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Nearby charging</Text>
        <Text style={styles.cardText}>Charger discovery foundation is ready.</Text>
        <Link href="/stations" asChild>
          <Pressable style={styles.button}>
            <Text style={styles.buttonText}>Explore stations</Text>
          </Pressable>
        </Link>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Driver payments</Text>
        <Text style={styles.cardText}>Top up your prepaid wallet with secure Razorpay checkout.</Text>
        <Link href="/login" asChild>
          <Pressable style={styles.button}>
            <Text style={styles.buttonText}>Sign in to your wallet</Text>
          </Pressable>
        </Link>
        <Link href="/wallet" asChild>
          <Pressable style={styles.secondaryButton}>
            <Text style={styles.secondaryButtonText}>Open wallet</Text>
          </Pressable>
        </Link>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, backgroundColor: '#f7f8fa', padding: 20, gap: 16 },
  hero: { backgroundColor: '#07111f', borderRadius: 20, padding: 24, gap: 8 },
  brand: { color: '#37d6a7', fontSize: 14, fontWeight: '700', textTransform: 'uppercase' },
  title: { color: '#ffffff', fontSize: 30, fontWeight: '800' },
  subtitle: { color: '#b8c1cf', fontSize: 16, lineHeight: 23 },
  card: { backgroundColor: '#ffffff', borderRadius: 16, padding: 20, gap: 10 },
  cardTitle: { color: '#101828', fontSize: 20, fontWeight: '700' },
  cardText: { color: '#667085', fontSize: 15 },
  button: { backgroundColor: '#0d9488', borderRadius: 10, paddingVertical: 13, alignItems: 'center', marginTop: 4 },
  buttonText: { color: '#ffffff', fontSize: 16, fontWeight: '700' },
  secondaryButton: { backgroundColor: '#e6f4f2', borderRadius: 10, paddingVertical: 13, alignItems: 'center', marginTop: 2 },
  secondaryButtonText: { color: '#0f766e', fontSize: 15, fontWeight: '700' },
});
