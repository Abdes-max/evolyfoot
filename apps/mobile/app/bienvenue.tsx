import { router } from "expo-router";
import { Text, View } from "react-native";
import { AuthButton, AuthScreen, authStyles } from "../components/auth-screen";

// Premier écran sans compte connecté : deux chemins, créer un compte ou se connecter.
export default function BienvenueScreen() {
  return (
    <AuthScreen align="end" form={false}>
      <View>
        <Text accessibilityRole="header" style={authStyles.welcomeTitle}>
          Prépare tes séances.{"\n"}
          <Text style={authStyles.welcomeAccent}>Fais progresser ton équipe.</Text>
        </Text>
        <Text style={authStyles.welcomeText}>Séances, matchs, convocations et suivi de chaque joueur, au même endroit.</Text>
        <View style={authStyles.welcomeRule} />
      </View>
      <AuthButton label="Commencer l’essai gratuit" onPress={() => router.push("/inscription")} />
      <AuthButton label="Se connecter" onPress={() => router.push("/connexion")} variant="secondary" />
    </AuthScreen>
  );
}
