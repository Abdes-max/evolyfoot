import { darkColors, fonts, radii, spacing } from "@evolyfoot/design-tokens";
import { StatusBar } from "expo-status-bar";
import { useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Image,
  ImageBackground,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  type TextInputProps,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Circle, Defs, Line, LinearGradient, Path, Rect, Stop } from "react-native-svg";

// Écrans de connexion et de mot de passe oublié de l'appli Joueur (même rendu que l'appli Coach) : photo de terrain plein
// écran, assombrie par un dégradé, toujours en thème sombre (le texte blanc doit rester lisible sur
// la photo, quel que soit le thème choisi dans l'appli).
const c = darkColors;
const background = require("../assets/auth-background.jpg");
const logo = require("../assets/auth-logo.png");

// `align` : formulaire calé en bas de l'écran (accueil) ou centré (connexion, inscription…).
export function AuthScreen({
  children,
  onClose,
  align = "center",
  form = true,
}: {
  children: ReactNode;
  onClose?: () => void;
  align?: "center" | "end";
  form?: boolean;
}) {
  // Un formulaire couvre le bas de la photo : elle s'assombrit plus tôt que sur l'accueil.
  const middle = form ? 0.45 : 0.2;
  return (
    <ImageBackground imageStyle={styles.photo} resizeMode="cover" source={background} style={styles.fill}>
      <StatusBar style="light" />
      <Svg height="100%" pointerEvents="none" preserveAspectRatio="none" style={StyleSheet.absoluteFill} width="100%">
        <Defs>
          <LinearGradient id="auth-shade" x1="0" x2="0" y1="0" y2="1">
            <Stop offset="0" stopColor="#05080d" stopOpacity="0.55" />
            <Stop offset="0.35" stopColor="#05080d" stopOpacity={middle} />
            <Stop offset="0.62" stopColor="#05080d" stopOpacity="0.78" />
            <Stop offset="1" stopColor="#05080d" stopOpacity="0.96" />
          </LinearGradient>
        </Defs>
        <Rect fill="url(#auth-shade)" height="100%" width="100%" x="0" y="0" />
      </Svg>
      <SafeAreaView edges={["top", "bottom"]} style={styles.fill}>
        <View style={styles.header}>
          <View accessibilityLabel="EvolyFoot" accessible style={styles.brand}>
            <Image source={logo} style={styles.logo} />
            <Text style={styles.brandText}>EvolyFoot</Text>
            <Text style={styles.brandTag}>Joueur</Text>
          </View>
          {onClose ? (
            <TouchableOpacity accessibilityLabel="Fermer" accessibilityRole="button" hitSlop={8} onPress={onClose} style={styles.close}>
              <Svg height={16} viewBox="0 0 16 16" width={16}>
                <Line stroke={c.ink} strokeLinecap="round" strokeWidth={2} x1={3} x2={13} y1={3} y2={13} />
                <Line stroke={c.ink} strokeLinecap="round" strokeWidth={2} x1={13} x2={3} y1={3} y2={13} />
              </Svg>
            </TouchableOpacity>
          ) : null}
        </View>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.fill}>
          <ScrollView contentContainerStyle={[styles.content, align === "end" ? styles.contentEnd : styles.contentCenter]} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ImageBackground>
  );
}

export function AuthTitle({ children, subtitle }: { children: string; subtitle?: string }) {
  return (
    <View style={styles.titleBlock}>
      <Text accessibilityRole="header" style={styles.title}>
        {children}
      </Text>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
    </View>
  );
}

export function AuthField({
  label,
  optional,
  hint,
  secure,
  ...input
}: { label: string; optional?: boolean; hint?: string; secure?: boolean } & TextInputProps) {
  const [visible, setVisible] = useState(false);
  return (
    <View style={styles.field}>
      <View style={styles.labelRow}>
        <Text style={styles.label}>{label}</Text>
        {optional ? <Text style={styles.optional}>Facultatif</Text> : null}
      </View>
      <View style={styles.inputWrap}>
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor="rgba(244,246,249,0.4)"
          secureTextEntry={secure && !visible}
          style={styles.input}
          {...input}
        />
        {secure ? (
          <TouchableOpacity
            accessibilityLabel={visible ? "Masquer le mot de passe" : "Afficher le mot de passe"}
            accessibilityRole="button"
            onPress={() => setVisible((current) => !current)}
            style={styles.eye}
          >
            <Svg fill="none" height={20} stroke="rgba(244,246,249,0.7)" strokeLinecap="round" strokeWidth={1.8} viewBox="0 0 24 24" width={20}>
              <Path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
              <Circle cx={12} cy={12} r={3} />
              {visible ? null : <Line x1={4} x2={20} y1={20} y2={4} />}
            </Svg>
          </TouchableOpacity>
        ) : null}
      </View>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

export function AuthButton({
  label,
  onPress,
  busy,
  disabled,
  variant = "primary",
}: {
  label: string;
  onPress: () => void;
  busy?: boolean;
  disabled?: boolean;
  variant?: "primary" | "secondary";
}) {
  const primary = variant === "primary";
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled || busy), busy: Boolean(busy) }}
      disabled={disabled || busy}
      onPress={onPress}
      style={[styles.button, primary ? styles.buttonPrimary : styles.buttonSecondary, (disabled || busy) && styles.buttonDisabled]}
    >
      {busy ? <ActivityIndicator color={primary ? c.primaryInk : c.ink} /> : null}
      <Text style={[styles.buttonText, primary ? styles.buttonTextPrimary : styles.buttonTextSecondary]}>{label}</Text>
    </TouchableOpacity>
  );
}

export function AuthError({ children }: { children: string }) {
  return children ? (
    <Text accessibilityLiveRegion="polite" accessibilityRole="alert" style={styles.error}>
      {children}
    </Text>
  ) : null;
}

export function AuthNotice({ children }: { children: ReactNode }) {
  return (
    <View accessibilityLiveRegion="polite" style={styles.notice}>
      {children}
    </View>
  );
}

// « Pas encore de compte ? Créer un compte » : question discrète, action en couleur.
export function AuthSwitch({ question, action, onPress }: { question: string; action: string; onPress: () => void }) {
  return (
    <TouchableOpacity accessibilityRole="link" onPress={onPress} style={styles.switch}>
      <Text style={styles.switchText}>
        {question} <Text style={styles.switchAction}>{action}</Text>
      </Text>
    </TouchableOpacity>
  );
}

export function AuthLink({ label, onPress, align = "center" }: { label: string; onPress: () => void; align?: "center" | "right" }) {
  return (
    <TouchableOpacity accessibilityRole="link" onPress={onPress} style={[styles.link, align === "right" && styles.linkRight]}>
      <Text style={styles.linkText}>{label}</Text>
    </TouchableOpacity>
  );
}

export const authStyles = StyleSheet.create({
  noticeTitle: { color: c.ink, fontSize: 15, fontWeight: "800" },
  noticeText: { color: c.muted, fontSize: 13.5, lineHeight: 20 },
  welcomeTitle: { color: c.ink, fontFamily: fonts.display, fontSize: 40, lineHeight: 42, textTransform: "uppercase" },
  welcomeAccent: { color: c.primary },
  welcomeText: { color: "rgba(244,246,249,0.78)", fontSize: 15, lineHeight: 22, marginTop: spacing.md },
  welcomeRule: { width: 44, height: 3, borderRadius: 2, backgroundColor: c.primary, marginTop: spacing.lg, marginBottom: spacing.lg },
});

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: "transparent" },
  photo: { width: "100%", height: "100%" },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  brand: { flexDirection: "row", alignItems: "center", gap: 10 },
  logo: { width: 36, height: 36, borderRadius: 9 },
  brandText: { color: c.ink, fontSize: 20, fontWeight: "800", letterSpacing: 0.2 },
  brandTag: {
    color: c.primary,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1,
    textTransform: "uppercase",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(62,198,245,0.5)",
  },
  close: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(18,25,36,0.6)",
    borderWidth: 1,
    borderColor: "rgba(244,246,249,0.18)",
  },
  content: { flexGrow: 1, paddingHorizontal: spacing.lg, paddingBottom: spacing.xl, gap: spacing.md },
  contentCenter: { justifyContent: "center" },
  contentEnd: { justifyContent: "flex-end" },
  titleBlock: { marginBottom: spacing.sm },
  title: { color: c.ink, fontFamily: fonts.display, fontSize: 40, lineHeight: 44, textTransform: "uppercase" },
  subtitle: { color: "rgba(244,246,249,0.75)", fontSize: 14, lineHeight: 21, marginTop: 6 },
  field: { gap: 8 },
  labelRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
  label: { color: "rgba(244,246,249,0.75)", fontSize: 12, fontWeight: "800", letterSpacing: 1.2, textTransform: "uppercase" },
  optional: { color: "rgba(244,246,249,0.55)", fontSize: 12, fontWeight: "600" },
  inputWrap: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 54,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: "rgba(244,246,249,0.2)",
    backgroundColor: "rgba(10,14,21,0.62)",
  },
  input: { flex: 1, minHeight: 54, paddingHorizontal: 18, color: c.ink, fontSize: 16 },
  eye: { width: 52, height: 54, alignItems: "center", justifyContent: "center" },
  hint: { color: "rgba(244,246,249,0.6)", fontSize: 12.5 },
  button: {
    minHeight: 56,
    borderRadius: radii.pill,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingHorizontal: spacing.lg,
  },
  buttonPrimary: { backgroundColor: c.primary },
  buttonSecondary: { backgroundColor: "rgba(18,25,36,0.72)", borderWidth: 1, borderColor: "rgba(244,246,249,0.22)" },
  buttonDisabled: { opacity: 0.6 },
  buttonText: { fontSize: 16, fontWeight: "800" },
  buttonTextPrimary: { color: c.primaryInk },
  buttonTextSecondary: { color: c.ink },
  error: {
    color: "#ffb3b3",
    fontSize: 13.5,
    lineHeight: 19,
    padding: 12,
    borderRadius: radii.sm,
    backgroundColor: "rgba(58,26,32,0.85)",
    borderWidth: 1,
    borderColor: "rgba(255,128,128,0.45)",
  },
  notice: {
    gap: 6,
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: "rgba(18,25,36,0.8)",
    borderWidth: 1,
    borderColor: "rgba(62,198,245,0.45)",
  },
  switch: { minHeight: 44, alignItems: "center", justifyContent: "center", marginTop: spacing.sm },
  switchText: { color: "rgba(244,246,249,0.65)", fontSize: 14, textAlign: "center" },
  switchAction: { color: c.primary, fontWeight: "800" },
  link: { minHeight: 44, justifyContent: "center", alignSelf: "center" },
  linkRight: { alignSelf: "flex-end", marginTop: -8 },
  linkText: { color: c.primary, fontSize: 14, fontWeight: "700" },
});
