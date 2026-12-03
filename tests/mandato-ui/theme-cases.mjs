import assert from "node:assert/strict";
import { button, field, poll } from "./actions.mjs";

async function assertAligned(page, name) {
  const target = button(page, name);
  await poll(async () => {
    const active = await target.boundingBox(),
      indicator = await page.locator(".mp-theme-indicator").boundingBox();
    return (
      active &&
      indicator &&
      Math.abs(active.x - indicator.x) <= 1 &&
      Math.abs(active.y - indicator.y) <= 1 &&
      Math.abs(active.width - indicator.width) <= 1 &&
      Math.abs(active.height - indicator.height) <= 1
    );
  }, "Theme indicator is not aligned with the selected button");
}

async function assertSliding(page, name) {
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  // Inspect the browser's real CSS interpolation deterministically, avoiding frame drops under CI load.
  const motion = page.evaluate(
    (name) =>
      new Promise((resolve, reject) => {
        const root = document.querySelector(".mp-theme-switch");
        const indicator = root.querySelector(".mp-theme-indicator");
        const target = [...root.querySelectorAll("button")].find((node) =>
          node.textContent.includes(name),
        );
        const start = indicator.getBoundingClientRect().x;
        const timer = setTimeout(() => {
          observer.disconnect();
          reject(Error("Theme selection did not change"));
        }, 3500);
        const observer = new MutationObserver(() => {
          if (target.getAttribute("aria-pressed") !== "true") return;
          observer.disconnect();
          clearTimeout(timer);
          try {
            void getComputedStyle(indicator).transform;
            const animation = indicator
              .getAnimations()
              .find((item) => item.transitionProperty === "transform");
            if (!animation) throw Error("No sliding CSS transition was created");
            const duration = Number(animation.effect.getTiming().duration);
            if (!(duration > 0)) throw Error("Sliding transition has no duration");
            animation.pause();
            const frames = [];
            for (const progress of [0, 0.25, 0.5, 0.75, 1]) {
              animation.currentTime = duration * progress;
              const rect = indicator.getBoundingClientRect(),
                css = getComputedStyle(indicator);
              frames.push({
                x: rect.x,
                width: rect.width,
                height: rect.height,
                opacity: css.opacity,
                visible: css.display !== "none" && css.visibility === "visible",
                same:
                  indicator === root.querySelector(".mp-theme-indicator") && indicator.isConnected,
              });
            }
            animation.finish();
            resolve({ start, end: frames[frames.length - 1].x, frames });
          } catch (error) {
            reject(error);
          }
        });
        observer.observe(root, {
          attributes: true,
          subtree: true,
          attributeFilter: ["aria-pressed"],
        });
      }),
    name,
  );
  const [result] = await Promise.all([motion, button(page, name).click()]);
  assert.ok(Math.abs(result.end - result.start) > 10, "Indicator did not move");
  const min = Math.min(result.start, result.end),
    max = Math.max(result.start, result.end);
  assert.ok(
    result.frames.some((frame) => frame.x > min + 0.1 && frame.x < max - 0.1),
    "Indicator jumped instead of sliding",
  );
  assert.ok(
    result.frames.every(
      (frame) =>
        frame.same && frame.visible && frame.opacity === "1" && frame.width > 0 && frame.height > 0,
    ),
    "Indicator disappeared or was replaced during the slide",
  );
  await assertAligned(page, name);
}

async function assertAttachedGlow(locator) {
  const css = await locator.evaluate(async (el) => {
    void getComputedStyle(el).boxShadow;
    await Promise.all(
      el
        .getAnimations()
        .filter((animation) => animation.effect.getComputedTiming().iterations !== Infinity)
        .map((animation) => animation.finished.catch(() => {})),
    );
    const css = getComputedStyle(el);
    return {
      focused: el.matches(":focus-visible"),
      outline: css.outlineStyle,
      offset: css.outlineOffset,
      shadow: css.boxShadow,
    };
  });
  assert.ok(css.focused, "Keyboard focus is missing");
  assert.equal(css.outline, "none", "Unexpected detached focus outline");
  assert.equal(css.offset, "0px", "Unexpected distance between focus and control");
  assert.notEqual(css.shadow, "none", "Focus glow is missing");
  const lengths = (css.shadow.match(/-?[\d.]+px/g) || []).map((value) => Number.parseFloat(value));
  assert.ok(lengths.length >= 4, "Shadow geometry is unavailable");
  for (let i = 0; i < lengths.length; i += 4)
    assert.ok(
      lengths[i + 2] > 0 && lengths[i + 3] === 0,
      `Focus uses a hard spread ring instead of an edge glow: ${css.shadow}`,
    );
}

export function registerThemeCases(add) {
  for (const fixture of ["login", "console"])
    for (const device of [
      { name: "desktop", viewport: { width: 1440, height: 1100 } },
      { name: "mobile", viewport: { width: 390, height: 844 } },
    ])
      add(
        {
          name: `${fixture}/theme-switch/${device.name}`,
          fixture,
          tags: [fixture, "theme-switch"],
          serial: true,
          viewport: device.viewport,
        },
        async ({ page, goto, shot }) => {
          await goto();
          await button(page, "Claro").click();
          await page.evaluate(() => document.fonts.ready.then(() => undefined));
          await assertAligned(page, "Claro");
          await assertSliding(page, "Azul escuro");
          await assertSliding(page, "Claro");
          await button(page, "Claro").press("Tab");
          await assertAttachedGlow(button(page, "Azul escuro"));
          await button(page, "Azul escuro").press("Enter");
          await assertAligned(page, "Azul escuro");
          assert.notEqual(
            await page
              .locator(".mp-theme-indicator")
              .evaluate((el) => getComputedStyle(el).boxShadow),
            "none",
            "Selection edge glow is missing",
          );
          await shot("selection-glow");
          if (fixture === "login") {
            await field(page, "E-mail").press("Tab");
            await assertAttachedGlow(field(page, "Senha"));
          } else {
            await button(page, "Novo gabinete").click();
            await poll(
              () =>
                page
                  .getByRole("heading", { name: "Um novo gabinete", exact: true })
                  .evaluate((el) => document.activeElement === el),
              "Dialog initial focus was not established",
            );
            await field(page, "E-mail do responsável").press("Tab");
            await assertAttachedGlow(field(page, "Validade em horas"));
            try {
              await button(page, "Fechar painel").click();
            } catch (error) {
              const diagnostic = await page.getByRole("dialog").evaluate((el) => {
                const css = getComputedStyle(el),
                  r = el.getBoundingClientRect();
                return {
                  x: r.x,
                  y: r.y,
                  width: r.width,
                  height: r.height,
                  translate: css.translate,
                  transform: css.transform,
                  tx: css.getPropertyValue("--tw-translate-x"),
                  ty: css.getPropertyValue("--tw-translate-y"),
                  classes: el.className,
                };
              });
              throw Error(`Dialog close is unreachable: ${JSON.stringify(diagnostic)}`, {
                cause: error,
              });
            }
            await page.locator(".mp-console-dialog").waitFor({ state: "detached" });
          }
          await page.emulateMedia({ reducedMotion: "reduce" });
          await button(page, "Claro").click();
          await assertAligned(page, "Claro");
          assert.equal(
            await page
              .locator(".mp-theme-indicator")
              .evaluate((el) => getComputedStyle(el).transitionDuration),
            "0s",
            "Reduced motion preference was ignored",
          );
        },
      );
}
