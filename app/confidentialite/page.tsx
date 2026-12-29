import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/Logo";
import { AnimationToggle } from "@/components/motion/AnimationToggle";
import { CONTROLLER, PRIVACY_UPDATED, SUPABASE_LOGS_KEPT, VERCEL_LOGS_KEPT } from "@/lib/privacy";

export const metadata: Metadata = {
  title: "Confidentialité · Constellation",
  description: "Les données que Constellation garde, où, combien de temps, et comment les récupérer ou les effacer.",
};

/**
 * Public page: what the site keeps about people (GDPR, articles 13 and 14).
 * Each statement comes from the code, from docs/securite-api.md (section 9)
 * or from lib/privacy.ts; update the page with whatever changes them.
 */
export default function PrivacyPage() {
  return (
    <main id="contenu" tabIndex={-1} className="grid h-dvh place-items-center overflow-y-auto p-4">
      <article className="glass flex w-full max-w-2xl flex-col gap-8 rounded-2xl p-7 text-sm leading-relaxed text-white/75">
        <header className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <Link href="/" aria-label="Constellation, accueil">
              <Logo />
            </Link>
            <AnimationToggle />
          </div>
          <h1 className="font-display text-2xl font-semibold text-white">Confidentialité</h1>
          <p>
            Constellation garde ton compte, ton ciel et un court journal de sécurité. Il n&apos;y a ni publicité, ni
            mesure d&apos;audience, ni cookie publicitaire. Sans compte, rien de ce que tu fais dans le ciel de
            démonstration n&apos;est enregistré.
          </p>
          <p className="text-xs text-white/60">
            Dernière mise à jour : <time dateTime={PRIVACY_UPDATED.iso}>{PRIVACY_UPDATED.label}</time>
          </p>
        </header>

        <Section title="Qui est responsable">
          <p>
            {CONTROLLER.name}, qui développe et administre le site. Pour toute question sur tes données, écris à{" "}
            <Anchor href={`mailto:${CONTROLLER.email}`}>{CONTROLLER.email}</Anchor>.
          </p>
        </Section>

        <Section title="Ce que le site garde, pourquoi et combien de temps">
          <Kept name="Ton compte">
            Ton email, ton mot de passe sous forme hachée (jamais en clair), un identifiant et les dates de création,
            de confirmation et de dernière connexion. Ils servent à te fournir le service que tu demandes (exécution
            du contrat), comme tes connexions et ton ciel. Ils sont gardés jusqu&apos;à la suppression du compte.
          </Kept>
          <Kept name="Tes connexions">
            Pour chaque session ouverte : ses dates, l&apos;adresse IP et le logiciel reçus à la connexion et, pour un
            jeton de l&apos;API, ses droits. Elles servent à te garder connecté, et sont gardées jusqu&apos;à ta
            déconnexion ou la suppression du compte.
          </Kept>
          <Kept name="Ton ciel">
            Tes centres, domaines et paliers : noms, descriptions, progression, dates et place dans le ciel. Ils sont
            gardés jusqu&apos;à ce que tu les supprimes, un par un ou avec ton compte.
          </Kept>
          <Kept name="L&apos;email de confirmation">
            Une copie de l&apos;email envoyé à l&apos;inscription, avec ton adresse, reste dans la boîte d&apos;envoi
            du site jusqu&apos;à ce que le responsable l&apos;efface. Supprimer ton compte ne l&apos;efface pas :
            demande-le au responsable.
          </Kept>
          <Kept name="Le journal de sécurité">
            Les connexions, les suppressions de compte et les requêtes refusées : date, adresse visitée, adresse IP et,
            s&apos;il est connu, identifiant du compte. Jamais ton email, ton mot de passe ni ton ciel. Il sert à
            repérer les abus (intérêt légitime : protéger le site). Il est gardé {VERCEL_LOGS_KEPT}.
          </Kept>
          <Kept name="Les journaux techniques de la base">
            Supabase garde la trace des requêtes reçues, qui peut contenir une adresse IP, pendant{" "}
            {SUPABASE_LOGS_KEPT}.
          </Kept>
        </Section>

        <Section title="Où sont tes données">
          <Kept name="Supabase">
            Garde les comptes et les ciels, dans une base située à Paris. Société établie à Singapour :{" "}
            <Anchor href="https://supabase.com/legal/privacy-resources/data-residency-and-transfers-faq">
              où Supabase traite les données
            </Anchor>
            .
          </Kept>
          <Kept name="Vercel">
            Fait tourner le site et garde le journal de sécurité. Les fonctions du site sont réglées sur Paris ; le
            code exécuté avant chaque page peut tourner dans une autre région. Société établie aux États-Unis :{" "}
            <Anchor href="https://vercel.com/legal/privacy-policy">confidentialité chez Vercel</Anchor>.
          </Kept>
          <Kept name="Google (Gmail)">
            Envoie l&apos;email de confirmation, depuis une adresse créée pour le site, et reçoit donc ton adresse.
            Société établie en Irlande, qui peut aussi traiter des données hors de l&apos;Union européenne :{" "}
            <Anchor href="https://policies.google.com/privacy?hl=fr">confidentialité chez Google</Anchor>.
          </Kept>
          <p>
            Supabase et Vercel sont hors de l&apos;Union européenne. Elles encadrent les transferts par les clauses
            contractuelles types de la Commission européenne (Supabase) et par le cadre de protection des données
            UE-États-Unis (Vercel).
          </p>
          <p>
            Le responsable du site a accès à la base pour l&apos;administrer. Les autres utilisateurs ne voient jamais
            ton ciel. Tes données ne sont ni vendues, ni transmises à d&apos;autres que ces trois sociétés.
          </p>
          <p>
            Une seule page charge des fichiers d&apos;un autre site : la documentation de l&apos;API, qui les demande à
            jsDelivr. Ce service reçoit alors ton adresse IP.
          </p>
        </Section>

        <Section title="Cookies et navigateur">
          <p>
            Le site pose seulement les cookies de ta session, à l&apos;inscription et à la connexion. Ils te gardent
            connecté, 400 jours au plus après ta dernière visite, et sont effacés à la déconnexion. Comme ils sont
            indispensables, ils ne demandent pas ton accord.
          </p>
          <p>
            Tes réglages d&apos;affichage (animations, vue du ciel, panneau replié) restent dans ton navigateur et ne
            sont jamais envoyés.
          </p>
        </Section>

        <Section title="Tes droits">
          <ul className="flex list-disc flex-col gap-2 pl-5">
            <li>
              <strong className="font-medium text-white">Récupérer tes données</strong> : bouton « Exporter mes
              données » de la page <Anchor href="/compte">Mon compte</Anchor>, dans un fichier JSON.
            </li>
            <li>
              <strong className="font-medium text-white">Les effacer</strong> : bouton « Supprimer mon compte » de la
              même page. L&apos;effacement est immédiat, et la base n&apos;a pas de sauvegarde automatique. Les
              journaux s&apos;effacent ensuite selon les durées ci-dessus ; pour la copie de l&apos;email de confirmation,
              écris au responsable.
            </li>
            <li>
              <strong className="font-medium text-white">Les corriger</strong> : ton ciel se modifie dans le site ;
              pour ton email, écris au responsable.
            </li>
            <li>
              <strong className="font-medium text-white">Consulter le reste, limiter un traitement ou t&apos;y
              opposer</strong> : écris au responsable, qui répond sous un mois.
            </li>
          </ul>
          <p>
            Si la réponse ne te convient pas, tu peux saisir la CNIL :{" "}
            <Anchor href="https://www.cnil.fr/fr/plaintes">adresser une plainte</Anchor>.
          </p>
        </Section>

        <p className="border-t border-white/[0.07] pt-6">
          <Anchor href="/">Retour au ciel</Anchor>
        </p>
      </article>
    </main>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-display text-lg font-semibold text-white">{title}</h2>
      {children}
    </section>
  );
}

/** One kind of data, or one host, with what is said about it. */
function Kept({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div>
      <h3 className="font-medium text-white">{name}</h3>
      <p>{children}</p>
    </div>
  );
}

function Anchor({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="link font-medium break-words text-violet-200">
      {children}
    </Link>
  );
}
