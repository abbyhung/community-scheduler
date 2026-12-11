import { createApp } from "vue";
import PrimeVue from "primevue/config";
import "primeicons/primeicons.css";
import "./style.css";
import App from "./App.vue";
createApp(App).use(PrimeVue, { unstyled: true }).mount("#app");
