import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

export default function RootLayout() {
  return (
    <>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: '#07111f' },
          headerTintColor: '#ffffff',
          contentStyle: { backgroundColor: '#f7f8fa' },
        }}
      />
    </>
  );
}
