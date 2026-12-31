import { fonts } from "@evolyfoot/design-tokens";
import { router, Stack, usePathname } from "expo-router";
import { useFonts } from "expo-font";
import { StatusBar } from "expo-status-bar";
import { useEffect, type ReactNode } from "react";
import { AuthProvider, useAuth } from "../lib/auth-context";
import { usePushNotifications } from "../lib/push";
import { ThemeProvider, useTheme } from "../lib/theme";
import { SnackbarHost } from "../components/snackbar";

// Lien web d’une notification → écran de l’appli Player.
function routeForLink(link: string): string {
  if (link.startsWith("/joueur/messages")) return "/messages";
  return link.startsWith("/joueur/calendrier") ? "/calendrier" : "/";
}

function AuthGate({ children }: { children: ReactNode }) {
  const { sessionToken, restoring } = useAuth();
  const pathname = usePathname();
  usePushNotifications(sessionToken, routeForLink);

  useEffect(() => {
    if (!restoring && !sessionToken && pathname !== "/connexion" && pathname !== "/mot-de-passe-oublie") {
      router.replace("/connexion");
    }
  }, [sessionToken, pathname, restoring]);

  return <>{restoring ? null : children}</>;
}

// Barre d'état claire sur le thème sombre, sombre sur le thème clair.
function ThemedStatusBar() {
  const { theme } = useTheme();
  return <StatusBar style={theme === "light" ? "dark" : "light"} />;
}

export default function RootLayout() {
  // Police des titres : l'appli s'affiche sans l'attendre (repli sur la police du système le temps du chargement).
  useFonts({ [fonts.display]: require("../assets/fonts/BarlowCondensed-ExtraBold.ttf") });
  return (
    <ThemeProvider>
      <AuthProvider>
        <ThemedStatusBar />
        <AuthGate>
          <Stack screenOptions={{ headerShown: false, animation: "fade" }} />
        </AuthGate>
        <SnackbarHost />
      </AuthProvider>
    </ThemeProvider>
  );
}
