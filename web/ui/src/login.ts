import { createApp } from "vue";
import LoginView from "./containers/LoginView.vue";
import { useTheme } from "./stores/theme";
import "./styles/index.css";

useTheme().iniciar();
createApp(LoginView).mount("#app");
