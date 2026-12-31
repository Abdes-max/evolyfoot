import { router } from "expo-router";
import { useEffect, useState } from "react";
import { AuthButton, AuthField, AuthLink, AuthScreen, AuthSwitch, AuthTitle, closeToWelcome } from "../components/auth-screen";
import { useAuth } from "../lib/auth-context";
import { pickSavedLogin } from "../lib/saved-login";
import { SnackbarMessage } from "../components/snackbar";

export default function ConnexionScreen() {
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Android : propose tout de suite les identifiants evolyfoot.com enregistrés (Google, Bitwarden…).
  useEffect(() => {
    let cancelled = false;
    pickSavedLogin().then((saved) => {
      if (cancelled || !saved) return;
      setEmail(saved.username);
      setPassword(saved.password);
      void submit(saved.username, saved.password);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function submit(loginEmail = email, loginPassword = password) {
    setError("");
    setSubmitting(true);
    const result = await login(loginEmail, loginPassword);
    setSubmitting(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.replace("/");
  }

  return (
    <AuthScreen align="end" onClose={closeToWelcome}>
      <AuthTitle subtitle="Retrouve ton équipe, tes séances et tes matchs.">Connexion</AuthTitle>
      <AuthField
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        label="Adresse e-mail"
        onChangeText={setEmail}
        placeholder="toi@club.fr"
        returnKeyType="next"
        textContentType="username"
        value={email}
      />
      <AuthField
        autoComplete="current-password"
        label="Mot de passe"
        onChangeText={setPassword}
        onSubmitEditing={() => submit()}
        placeholder="Ton mot de passe"
        returnKeyType="go"
        secure
        textContentType="password"
        value={password}
      />
      <AuthLink align="right" label="Mot de passe oublié ?" onPress={() => router.push("/mot-de-passe-oublie")} />
      <SnackbarMessage kind="error" onShown={setError} text={error} />
      <AuthButton busy={submitting} label={submitting ? "Connexion…" : "Se connecter"} onPress={() => submit()} />
      <AuthSwitch action="Créer un compte" onPress={() => router.replace("/inscription")} question="Pas encore de compte ?" />
    </AuthScreen>
  );
}
