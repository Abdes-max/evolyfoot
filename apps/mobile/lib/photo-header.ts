import { Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

// Écrans dont la photo de fond passe derrière l'en-tête (transparent).
export const PHOTO_HEADER_SCREENS = [
  "seances",
  "match",
  "equipe",
  "messages/index",
  "match/[id]",
  "equipe/[id]",
  "seance/[id]",
  "competition/[id]",
  "saison/seance/[number]",
  "observations/[id]",
  "bibliotheque/[id]",
  "bibliotheque",
  "observations",
  "saison",
  "statistiques",
  "plan",
  "profil",
  "notifications",
];

// Largeur des titres : ils passent à la ligne avant le ballon de la photo.
export const PHOTO_TITLE_WIDTH = 240;

const BAR_HEIGHT = Platform.OS === "android" ? 56 : Platform.OS === "web" ? 64 : 44;

// Place à laisser sous l'en-tête. Sur iPhone, SafeAreaView décale déjà le contenu sous l'encoche.
export function usePhotoHeaderHeight(): number {
  const insets = useSafeAreaInsets();
  return BAR_HEIGHT + (Platform.OS === "ios" ? 0 : insets.top) + 12;
}

export function useHeaderBandHeight(): number {
  return BAR_HEIGHT + useSafeAreaInsets().top;
}
