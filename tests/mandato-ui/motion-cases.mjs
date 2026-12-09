import assert from "node:assert/strict";
import { matrix, button, closeStable, centerDialog } from "./actions.mjs";

export function registerMotionCases(add) {
  for (const variant of matrix) add({
    ...variant, name: `console/motion/${variant.name}`, fixture: "console",
    tags: ["console", "motion"], serial: true,
  }, async ({ page, goto }) => {
    await goto();
    await button(page, variant.theme).click();
    for (const name of ["Novo gabinete", "Ver detalhes de Gabinete Aurora"]) {
      const trigger = button(page, name);
      await trigger.scrollIntoViewIfNeeded();
      const source = await trigger.boundingBox();
      const spring = page.evaluate(() => new Promise((resolve) => {
        document.addEventListener("pointerup", (event) => {
          const animation = event.target.closest("button")?.getAnimations().find((item) => item.id === "mp-control-spring");
          resolve(animation ? animation.effect.getKeyframes().map((frame) => Number(frame.transform.match(/scale\(([^)]+)\)/)[1])) : []);
        }, { once: true });
      }));
      await trigger.click();
      const springFrames = await spring;
      assert.ok(springFrames.length > 2 && Math.min(...springFrames) < 1 && Math.max(...springFrames) > 1);
      assert.equal(springFrames.at(-1), 1);
      const dialog = page.getByRole("dialog");
      await dialog.waitFor();
      const motion = await dialog.evaluate((el) => {
        const animation = el.getAnimations().find((item) => item.animationName === "mp-panel-enter");
        if (!animation) throw Error("Missing panel entry animation");
        animation.pause();
        const duration = Number(animation.effect.getTiming().duration);
        const frames = [0, .5, 1].map((progress) => {
          animation.currentTime = duration * progress;
          const css = getComputedStyle(el), rect = el.getBoundingClientRect();
          return { x: rect.x, y: rect.y, width: rect.width, height: rect.height,
            opacity: Number(css.opacity), origin: css.transformOrigin, easing: css.animationTimingFunction };
        });
        animation.finish();
        return { duration, frames, width: el.offsetWidth, height: el.offsetHeight,
          style: el.style.cssText, computedOrigin: getComputedStyle(el).getPropertyValue("--mp-origin-x"), viewport: [innerWidth, innerHeight] };
      });
      assert.ok(motion.duration >= 240 && motion.duration <= 360);
      const [start, middle, end] = motion.frames;
      assert.ok(start.width < middle.width && middle.width < end.width);
      assert.equal(start.opacity, 0);
      assert.equal(end.opacity, 1);
      assert.equal(end.easing, "cubic-bezier(0.16, 1, 0.3, 1)");
      const origin = end.origin.split(" ").map(parseFloat);
      assert.ok(Math.abs(origin[0] - (motion.width / 2 + source.x + source.width / 2 - motion.viewport[0] / 2)) < 2, JSON.stringify({ origin, motion, source }));
      assert.ok(Math.abs(origin[1] - (motion.height / 2 + source.y + source.height / 2 - motion.viewport[1] / 2)) < 2);
      await centerDialog(page);
      // Observe the real closing state before Base UI removes the node.
      const exit = dialog.evaluate((el) => new Promise((resolve, reject) => {
        const timer = setTimeout(() => { observer.disconnect(); reject(Error("Missing exit state")); }, 3000);
        const observer = new MutationObserver(() => {
          if (!el.hasAttribute("data-closed")) return;
          const css = getComputedStyle(el);
          observer.disconnect(); clearTimeout(timer);
          resolve({ name: css.animationName, easing: css.animationTimingFunction, origin: css.transformOrigin, height: el.offsetHeight });
        });
        observer.observe(el, { attributes: true });
      }));
      await closeStable(page);
      const closing = await exit;
      assert.equal(closing.name, "mp-panel-exit");
      assert.equal(closing.easing, "cubic-bezier(0.7, 0, 0.84, 0)");
      const exitOrigin = closing.origin.split(" ").map(parseFloat);
      assert.ok(Math.abs(exitOrigin[0] - origin[0]) < 1);
      assert.ok(Math.abs((exitOrigin[1] - closing.height / 2) - (origin[1] - motion.height / 2)) < 1);
    }
    await page.emulateMedia({ reducedMotion: "reduce" });
    await button(page, "Novo gabinete").click();
    await page.getByRole("dialog").waitFor();
    assert.equal(await page.getByRole("dialog").evaluate((el) => getComputedStyle(el).animationName), "none");
    await centerDialog(page);
    await button(page, "Fechar painel").click();
    await page.getByRole("dialog").waitFor({ state: "detached" });
    assert.equal(await page.locator(".mp-console-backdrop").count(), 0);
  });
}
