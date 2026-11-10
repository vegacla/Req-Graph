import { createApp } from "vue";
import App from "./App.vue";
import { iniciarApp } from "./stores/app";
import "./styles/index.css";

createApp(App).mount("#app");
void iniciarApp();
