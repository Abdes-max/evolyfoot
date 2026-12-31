import { router } from "expo-router";
import { useState } from "react";
import { AuthButton, AuthField, AuthScreen, AuthSwitch, AuthTitle, closeToWelcome } from "../components/auth-screen";
import { useAuth } from "../lib/auth-context";
import { SnackbarMessage } from "../components/snackbar";

export default function InscriptionScreen() {
  const { register } = useAuth();
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit() {
    setError("");
    setSubmitting(true);
    const result = await register(email, password, displayName);
    setSubmitting(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.replace("/onboarding");
  }

  return (
    <AuthScreen align="end" onClose={closeToWelcome}>
      <AuthTitle subtitle="14 jours d’essai gratuit, sans carte bancaire.">Inscription</AuthTitle>
      <AuthField
        autoComplete="name"
        label="Prénom et nom"
        onChangeText={setDisplayName}
        placeholder="Ex. Karim Benali"
        returnKeyType="next"
        textContentType="name"
        value={displayName}
      />
      <AuthField
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        label="Adresse e-mail"
        onChangeText={setEmail}
        placeholder="toi@club.fr"
        returnKeyType="next"
        textContentType="emailAddress"
        value={email}
      />
      <AuthField
        autoComplete="new-password"
        hint="Au moins 10 caractères."
        label="Mot de passe"
        onChangeText={setPassword}
        onSubmitEditing={submit}
        placeholder="Choisis un mot de passe"
        returnKeyType="go"
        secure
        textContentType="newPassword"
        value={password}
      />
      <SnackbarMessage kind="error" onShown={setError} text={error} />
      <AuthButton busy={submitting} label={submitting ? "Création…" : "Créer mon compte"} onPress={submit} />
      <AuthSwitch action="Se connecter" onPress={() => router.replace("/connexion")} question="Déjà un compte ?" />
    </AuthScreen>
  );
}
