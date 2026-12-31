import { router } from "expo-router";
import { useState } from "react";
import { Text } from "react-native";
import { AuthButton, AuthField, AuthNotice, AuthScreen, AuthSwitch, AuthTitle, authStyles } from "../components/auth-screen";
import { apiBaseUrl } from "../lib/api";
import { SnackbarMessage } from "../components/snackbar";

// Même route que la page web /mot-de-passe-oublie : le lien de réinitialisation arrive par e-mail
// et s'ouvre sur le site. La réponse est la même que le compte existe ou non.
export default function MotDePasseOublieScreen() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function submit() {
    setError("");
    if (!email.trim()) {
      setError("Indique ton adresse e-mail.");
      return;
    }
    setSubmitting(true);
    try {
      const response = await fetch(`${apiBaseUrl()}/api/auth/forgot-password`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        setError(typeof body?.error === "string" ? body.error : "Une erreur est survenue, réessaie.");
        return;
      }
      setSent(true);
    } catch {
      setError("Pas de connexion internet ? Réessaie dans un instant.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthScreen align="end" onClose={() => (router.canGoBack() ? router.back() : router.replace("/connexion"))}>
      <AuthTitle subtitle="Indique l’adresse e-mail de ton compte : on t’envoie un lien pour choisir un nouveau mot de passe.">Mot de passe oublié</AuthTitle>
      {sent ? (
        <AuthNotice>
          <Text style={authStyles.noticeTitle}>Vérifie ta boîte mail</Text>
          <Text style={authStyles.noticeText}>
            Si un compte existe pour {email.trim()}, tu vas recevoir un lien valable une heure. Pense à regarder dans les courriers indésirables.
          </Text>
        </AuthNotice>
      ) : (
        <>
          <AuthField
            autoCapitalize="none"
            autoComplete="email"
            autoFocus
            keyboardType="email-address"
            label="Adresse e-mail"
            onChangeText={setEmail}
            onSubmitEditing={submit}
            placeholder="toi@exemple.fr"
            returnKeyType="send"
            textContentType="emailAddress"
            value={email}
          />
          <SnackbarMessage kind="error" onShown={setError} text={error} />
          <AuthButton busy={submitting} label={submitting ? "Envoi…" : "Recevoir le lien"} onPress={submit} />
        </>
      )}
      <AuthSwitch action="Se connecter" onPress={() => router.replace("/connexion")} question="Tu t’en souviens ?" />
    </AuthScreen>
  );
}
