import { createRoot } from "react-dom/client";
import { App } from "./app.js";
import "./styles.css";
import "./learner-screens.css";
import "./exam-screens.css";
import "./learner-theme.css";

const root = document.getElementById("root");
if (!root) throw new Error("The quiz app requires a root element.");
createRoot(root).render(<App />);
