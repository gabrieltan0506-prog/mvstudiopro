import { expect, it } from "vitest";
import { build } from "esbuild";
import puppeteer from "puppeteer";
import path from "node:path";

it("顾问锁住双击，只保留最近四轮，换简介后不再传旧对话", async () => {
  const bundle = await build({
    stdin: {
      resolveDir: process.cwd(),
      loader: "tsx",
      contents: `
      import React from 'react';
      import {createRoot} from 'react-dom/client';
      import {VideoIdeaPanel} from './client/src/components/platform/VideoIdeaPanel';
      const requests = [];
      const root = createRoot(document.getElementById("root"));
      function render(profile) {
        root.render(<VideoIdeaPanel profile={profile} limit={8000} onApply={()=>{}} recommendation={{
          authenticated:true,ready:true,busy:false,count:1,cost:12,
          onRequest: async ({chat})=>{
            requests.push(chat.history.map(r=>r.message));
            document.body.dataset.history=JSON.stringify(requests);
            await new Promise(resolve=>setTimeout(resolve,30));
            const id=String(requests.length);
            return {reply:"先说说会议经历，换成哪种口吻呢？第"+id+"轮。",
              topics:[{id,videoIdeaId:83,title:"会议中的那杯咖啡",hookSketch:"从喝咖啡开始讲。"}]};
          }
        }}/>);
      }
      render('教职场新人讲会议沟通');
      document.querySelector('#change').onclick=()=>render('给新手爸妈讲绘本阅读');
    `,
    },
    bundle: true,
    write: false,
    platform: "browser",
    format: "iife",
    jsx: "automatic",
    alias: {
      "@": path.resolve("client/src"),
      "@shared": path.resolve("shared"),
    },
    define: { "process.env.NODE_ENV": '"production"' },
  });
  const browser = await puppeteer.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent(
      '<button id="change">切换简介</button><div id="root"></div>'
    );
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    await page.waitForSelector("summary");
    await page.click("summary");
    const send = async (n: number) => {
      await page.type("#idea-chat-input", "需求" + n);
      await page.evaluate(() => {
        const b = Array.from(document.querySelectorAll("button")).find(el =>
          el.innerText.includes("发送并推荐")
        )!;
        b.click();
        b.click();
      });
      await page.waitForFunction(
        k => document.body.innerText.includes("第" + k + "轮。"),
        {},
        n
      );
      expect(
        await page.$eval(
          "section[aria-label='AI 选题顾问']",
          el => el.textContent
        )
      ).not.toContain("输入已保留");
    };
    for (let i = 1; i <= 6; i++) await send(i);
    await page.click("#change");
    await page.waitForSelector("section[aria-label='AI 选题顾问'] input");
    await send(7);
    const calls = await page.evaluate(() =>
      JSON.parse(document.body.dataset.history!)
    );
    expect(calls).toHaveLength(7);
    expect(calls[5]).toEqual(["需求2", "需求3", "需求4", "需求5"]);
    expect(calls[6]).toEqual([]);
  } finally {
    await browser.close();
  }
}, 60_000);
