import Ionicons from "@expo/vector-icons/Ionicons";
import { Tabs } from "expo-router";
import type { ComponentProps } from "react";
import type { ColorValue } from "react-native";
import { colors } from "@/ui";

type Icon = ComponentProps<typeof Ionicons>["name"];
const icon =
  (name: Icon) =>
  ({ color, size }: { color: ColorValue; size: number }) => (
    <Ionicons name={name} color={typeof color === "string" ? color : colors.muted} size={size} />
  );

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Pass", tabBarIcon: icon("qr-code") }} />
      <Tabs.Screen name="classes" options={{ title: "Classes", tabBarIcon: icon("calendar") }} />
      <Tabs.Screen name="payments" options={{ title: "Payments", tabBarIcon: icon("wallet") }} />
      <Tabs.Screen name="profile" options={{ title: "Profile", tabBarIcon: icon("person") }} />
    </Tabs>
  );
}
