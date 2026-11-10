import { mount } from "@vue/test-utils";
import { expect, test } from "vitest";
import App from "./App.vue";
test("monta", async () => {
  const w = mount(App);
  await w.find("button").trigger("click");
  expect(w.text()).toBe("2");
});
