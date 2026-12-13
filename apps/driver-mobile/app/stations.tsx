import { ScrollView, StyleSheet, Text, View } from 'react-native';

const stations = [
  { name: 'Central Plaza', address: 'Downtown charging hub', status: 'Available' },
  { name: 'Metro Depot', address: 'Public fast charging', status: 'Busy' },
];

export default function StationsScreen() {
  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>Nearby stations</Text>
      {stations.map((station) => (
        <View key={station.name} style={styles.card}>
          <View>
            <Text style={styles.name}>{station.name}</Text>
            <Text style={styles.address}>{station.address}</Text>
          </View>
          <Text style={styles.status}>{station.status}</Text>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, backgroundColor: '#f7f8fa', padding: 20, gap: 12 },
  title: { color: '#101828', fontSize: 24, fontWeight: '800', marginBottom: 4 },
  card: { backgroundColor: '#ffffff', borderRadius: 14, padding: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  name: { color: '#101828', fontSize: 17, fontWeight: '700' },
  address: { color: '#667085', marginTop: 3 },
  status: { color: '#08785f', backgroundColor: '#dff8ef', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, fontWeight: '700' },
});
