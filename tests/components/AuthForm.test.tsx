import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthForm } from "../../components/auth/AuthForm";
import { NOT_CONFIGURED, type AuthState } from "../../lib/actions/types";

/*
 * components/auth/AuthForm.tsx: the sign-in and sign-up card. The Server
 * Actions are replaced by stubs: lib/actions/auth.ts has its own tests
 * (tests/actions/auth.test.ts); here we check what the user sees and sends.
 */

const actions = vi.hoisted(() => ({
  signIn: vi.fn<(previous: AuthState, formData: FormData) => Promise<AuthState>>(),
  signUp: vi.fn<(previous: AuthState, formData: FormData) => Promise<AuthState>>(),
}));
vi.mock("@/lib/actions/auth", () => actions);

const NOTHING: AuthState = { error: null, notice: null };

async function fillAndSubmit(email: string, password: string, submit: string) {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText("Email"), email);
  await user.type(screen.getByLabelText("Mot de passe"), password);
  await user.click(screen.getByRole("button", { name: submit }));
  return user;
}

describe("AuthForm", () => {
  beforeEach(() => {
    actions.signIn.mockReset().mockResolvedValue(NOTHING);
    actions.signUp.mockReset().mockResolvedValue(NOTHING);
  });

  describe("connexion", () => {
    it("affiche un titre, deux champs étiquetés et le lien vers l'inscription", () => {
      // Act
      render(<AuthForm mode="login" configured />);

      // Assert
      expect(screen.getByRole("heading", { level: 1, name: "Retrouve ton ciel" })).toBeInTheDocument();
      expect(screen.getByLabelText("Email")).toHaveAttribute("type", "email");
      expect(screen.getByLabelText("Email")).toBeRequired();
      expect(screen.getByLabelText("Mot de passe")).toHaveAttribute("autoComplete", "current-password");
      expect(screen.getByRole("link", { name: "Inscription" })).toHaveAttribute("href", "/register");
      expect(screen.getByRole("link", { name: "Inscription" })).toHaveClass("link");
      expect(screen.getByRole("link", { name: "Constellation, accueil" })).toHaveAttribute("href", "/");
    });

    it("place le formulaire dans la zone principale, où mène le lien « Aller au contenu »", () => {
      // Act
      render(<AuthForm mode="login" configured />);

      // Assert
      expect(screen.getByRole("main")).toHaveAttribute("id", "contenu");
      expect(screen.getByRole("main")).toHaveAttribute("tabindex", "-1");
    });

    it("propose de mettre les animations du fond en pause", () => {
      // Act
      render(<AuthForm mode="login" configured />);

      // Assert
      expect(screen.getByRole("button", { name: "Mettre les animations en pause" })).toHaveAttribute(
        "aria-pressed",
        "false",
      );
    });

    it("envoie l'email et le mot de passe saisis à l'action signIn", async () => {
      // Arrange
      render(<AuthForm mode="login" configured />);

      // Act
      await fillAndSubmit("alice@exemple.fr", "motdepasse", "Connexion");

      // Assert
      expect(actions.signIn).toHaveBeenCalledOnce();
      expect(actions.signUp).not.toHaveBeenCalled();
      const formData = actions.signIn.mock.calls[0][1];
      expect(formData.get("email")).toBe("alice@exemple.fr");
      expect(formData.get("password")).toBe("motdepasse");
    });

    it("annonce l'erreur renvoyée par le serveur dans une alerte", async () => {
      // Arrange
      actions.signIn.mockResolvedValue({ error: "Email ou mot de passe incorrect.", notice: null });
      render(<AuthForm mode="login" configured />);

      // Act
      await fillAndSubmit("alice@exemple.fr", "mauvais-mdp", "Connexion");

      // Assert
      expect(await screen.findByRole("alert")).toHaveTextContent("Email ou mot de passe incorrect.");
    });

    it("désactive le bouton et indique l'attente pendant l'envoi", async () => {
      // Arrange
      let answer: (state: AuthState) => void = () => {};
      actions.signIn.mockReturnValue(new Promise((resolve) => (answer = resolve)));
      render(<AuthForm mode="login" configured />);

      // Act
      await fillAndSubmit("alice@exemple.fr", "motdepasse", "Connexion");

      // Assert
      const button = await screen.findByRole("button", { name: "Connexion…" });
      expect(button).toBeDisabled();

      // Act
      answer(NOTHING);

      // Assert
      expect(await screen.findByRole("button", { name: "Connexion" })).toBeEnabled();
    });
  });

  describe("inscription", () => {
    it("affiche son titre, la consigne de longueur et le lien vers la connexion", () => {
      // Act
      render(<AuthForm mode="register" configured />);

      // Assert
      expect(screen.getByRole("heading", { level: 1, name: "Crée ton ciel" })).toBeInTheDocument();
      // The length rule is read after the field's name, as its description.
      const password = screen.getByLabelText("Mot de passe");
      expect(password).toHaveAccessibleDescription("8 caractères minimum.");
      expect(password).toHaveAttribute("minLength", "8");
      expect(password).toHaveAttribute("autoComplete", "new-password");
      expect(screen.getByRole("link", { name: "Connexion" })).toHaveAttribute("href", "/login");
      expect(screen.getByRole("link", { name: "Connexion" })).toHaveClass("link");
    });

    it("envoie le formulaire à l'action signUp et annonce le message de confirmation", async () => {
      // Arrange
      actions.signUp.mockResolvedValue({ error: null, notice: "Vérifie ta boîte mail." });
      render(<AuthForm mode="register" configured />);

      // Act
      await fillAndSubmit("bob@exemple.fr", "motdepasse", "Inscription");

      // Assert
      expect(actions.signUp).toHaveBeenCalledOnce();
      expect(actions.signIn).not.toHaveBeenCalled();
      expect(await screen.findByRole("status")).toHaveTextContent("Vérifie ta boîte mail.");
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
  });

  it.each(["login", "register"] as const)("mène à la page de confidentialité (%s)", (mode) => {
    // Act
    render(<AuthForm mode={mode} configured />);

    // Assert
    expect(screen.getByRole("link", { name: "Confidentialité" })).toHaveAttribute("href", "/confidentialite");
  });

  describe("Supabase non configuré", () => {
    it("explique pourquoi et bloque l'envoi", async () => {
      // Arrange
      const user = userEvent.setup();
      render(<AuthForm mode="login" configured={false} />);

      // Act
      await user.click(screen.getByRole("button", { name: "Connexion" }));

      // Assert
      expect(screen.getByText(NOT_CONFIGURED)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Connexion" })).toBeDisabled();
      expect(actions.signIn).not.toHaveBeenCalled();
    });
  });
});
