import type { Metadata } from "next";
import { LegalPage } from "../legal-page";

export const metadata: Metadata = { title: "Politique de confidentialité — EvolyFoot" };

export default function ConfidentialitePage() {
  return (
    <LegalPage
      intro="Comment EvolyFoot collecte, utilise et protège les données de l’éducateur et, via son compte, celles de son équipe."
      title="Politique de confidentialité"
      updatedAt="12 novembre 2026"
      sections={[
        {
          title: "Responsable de traitement",
          paragraphs: [
            "KELTO Studio, entreprise individuelle (EI), 485 route d’Eguilles, Résidence Les Jardins de la Chapelle, 13090 Aix-en-Provence, est responsable du traitement des données décrites ci-dessous. Contact : contact@evolyfoot.com.",
          ],
        },
        {
          title: "Données collectées",
          paragraphs: [
            "Compte éducateur : nom, e-mail, mot de passe (chiffré), informations de profil renseignées volontairement.",
            "Effectif et suivi : identité et coordonnées des joueurs saisies par l’éducateur, présences, évaluations, diagnostics et observations.",
            "Compte joueur / tuteur : nom, e-mail, mot de passe (chiffré), créés à l’acceptation d’une invitation envoyée par l’éducateur.",
            "Abonnement : formule, échéances, adresse de facturation et n° de TVA éventuel. Les données de carte bancaire sont saisies et conservées par Stripe, jamais par EvolyFoot.",
          ],
        },
        {
          title: "Finalités et base légale",
          paragraphs: [
            "Ces données sont traitées pour fournir le service (exécution du contrat d’utilisation), assurer la sécurité des comptes, et répondre aux demandes envoyées via le formulaire de contact (intérêt légitime).",
          ],
        },
        {
          title: "Destinataires",
          paragraphs: [
            "Les données de l’effectif d’une équipe sont visibles uniquement par l’éducateur de cette équipe et, pour un joueur donné, par le compte joueur/tuteur qu’il a lui-même invité et limité à sa propre fiche. Aucune donnée n’est cédée à des tiers à des fins commerciales.",
            "Si l’éducateur envoie son équipe vers EvolyFoot Vision, notre service d’analyse vidéo, celui-ci reçoit le nom de l’équipe, sa catégorie et, pour chaque joueur, prénom, nom, poste, numéro et pied fort. Rien n’est envoyé sans cette action. En retour, EvolyFoot lit les notes que Vision calcule pour ces joueurs, sans les vidéos ; l’éducateur peut arrêter cette lecture à tout moment depuis la page Équipe.",
          ],
        },
        {
          title: "Prestataires techniques",
          paragraphs: [
            "Hostinger héberge le site, l’application et leurs données sur ses serveurs.",
            "Stripe traite les paiements et les abonnements, et envoie les factures et reçus par e-mail.",
            "Brevo achemine les e-mails du service : confirmation d’adresse, mot de passe oublié.",
            "Photon, service fondé sur OpenStreetMap, reçoit le texte saisi dans le champ Lieu pour proposer des adresses. La demande passe par nos serveurs : ton adresse IP ne lui est pas transmise.",
            "Google Maps affiche les cartes de lieu, uniquement après ton accord dans l’application. Google reçoit alors l’adresse affichée et ton adresse IP.",
          ],
        },
        {
          title: "Durée de conservation",
          paragraphs: [
            "Les données sont conservées le temps de l’utilisation active du compte, puis 3 ans après la dernière connexion, sauf demande de suppression anticipée.",
            "Les factures et données de paiement sont conservées 10 ans, durée imposée par les obligations comptables.",
          ],
        },
        {
          title: "Droits des personnes",
          paragraphs: [
            "Depuis ton profil, tu peux télécharger toutes tes données et supprimer ton compte. Pour un compte éducateur, la suppression efface aussi l’équipe, ses joueurs et les comptes tuteur liés.",
            "Conformément au RGPD, toute personne concernée dispose d’un droit d’accès, de rectification, d’effacement, de limitation et de portabilité de ses données, exerçable auprès de contact@evolyfoot.com. Tu peux aussi saisir la CNIL (www.cnil.fr).",
          ],
        },
        {
          title: "Sécurité",
          paragraphs: [
            "Les mots de passe sont stockés sous forme hachée. Les accès aux données d’une équipe sont strictement réservés à l’éducateur qui la gère et aux comptes joueur/tuteur qu’il invite.",
          ],
        },
        {
          title: "Cookies",
          paragraphs: ["EvolyFoot utilise un cookie de session strictement nécessaire à la connexion. Aucun cookie publicitaire n’est déposé."],
        },
      ]}
    />
  );
}
