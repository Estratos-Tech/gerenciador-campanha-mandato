import assert from "node:assert/strict";
import { matrix, button, assertNoOverflow, centerDialog } from "./actions.mjs";

function luminance(hex) {
  const rgb = hex.match(/[a-f0-9]{2}/gi).slice(0, 3).map((part) => parseInt(part, 16) / 255)
    .map((value) => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
  return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
}
function contrast(a, b) {
  const values = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (values[1] + .05) / (values[0] + .05);
}

export function registerTypographyCases(add) {
  for (const variant of matrix) add({
    ...variant, name: `console/typography/${variant.name}`, fixture: "console",
    tags: ["console", "typography"],
  }, async ({ page, goto, shot }) => {
    await goto();
    await button(page, variant.theme).click();
    await page.locator(".mp-office-identity h3").first().waitFor();
    const styles = await page.evaluate(() => {
      const css = (selector) => getComputedStyle(document.querySelector(selector));
      const theme = css(".mp-console");
      return {
        body: css(".mp-office-identity h3").fontSize,
        auxiliary: css(".mp-office-identity small").fontSize,
        leading: css(".mp-office-revision").lineHeight,
        numbers: css(".mp-office-revision").fontVariantNumeric,
        muted: theme.getPropertyValue("--mp-muted").trim(),
        accent: theme.getPropertyValue("--mp-accent").trim(),

      };
    });
    assert.equal(styles.body, "16px");
    assert.equal(styles.auxiliary, "14px");
    assert.ok(parseFloat(styles.leading) >= 14 * 1.4);
    assert.equal(styles.numbers, "tabular-nums");
    // Conservative palette samples: darkest light surface, brightest dark glass corner.
    const background = variant.theme === "Claro" ? "#d2eeeb" : "#355f85";
    assert.ok(contrast(styles.muted, background) >= 4.5, "Secondary text contrast below 4.5:1");
    assert.ok(contrast(styles.accent, background) >= 4.5, "Accent text contrast below 4.5:1");
    await assertNoOverflow(page);
    await shot("typography");
    await button(page, "Novo gabinete").click();
    await page.getByRole("dialog").waitFor();
    await centerDialog(page);
    assert.equal(await page.locator("#mp-expiry").evaluate((el) => getComputedStyle(el).fontSize), "16px");
    assert.equal(await page.locator(".mp-field-hint").first().evaluate((el) => getComputedStyle(el).fontSize), "14px");
    const overflow = await page.getByRole("dialog").evaluate((el) => el.scrollWidth > el.clientWidth + 1);
    assert.equal(overflow, false, "Dialog has horizontal overflow");
    await assertNoOverflow(page);
  });
}
