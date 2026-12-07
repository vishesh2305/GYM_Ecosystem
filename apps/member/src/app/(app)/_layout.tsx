import { Stack } from "expo-router";
import { useAuth } from "@/lib/auth";

/** Members of several gyms pick one first; the tabs are for that gym. */
export default function AppLayout() {
  const { orgId } = useAuth();
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={orgId !== null}>
        <Stack.Screen name="(tabs)" />
      </Stack.Protected>
      <Stack.Screen name="gyms" />
    </Stack>
  );
}
