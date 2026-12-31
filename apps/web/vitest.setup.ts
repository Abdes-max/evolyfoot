import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";
import { forgetSharedGets } from "./src/app/shared-get";
import { snackbar } from "./src/app/snackbar";

afterEach(() => {
  cleanup();
  // Chaque test simule sa propre session : celle gardée par sharedGet ne doit pas passer au test suivant.
  forgetSharedGets();
  // Un message encore affiché ne doit pas passer au test suivant.
  snackbar.getMessages().forEach((message) => snackbar.dismiss(message.id));
});
