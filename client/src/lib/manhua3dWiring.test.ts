import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  MANHUA_3D_DETAILED_BUILD_CREDITS,
  MANHUA_3D_STANDARD_BUILD_CREDITS,
} from "@shared/manhua3dPricing";

const CANVAS = readFileSync(
  new URL("../pages/OmniCanvas.tsx", import.meta.url),
  "utf8"
);
const WORKBENCH = readFileSync(
  new URL("../components/ManhuaScriptWorkbench.tsx", import.meta.url),
  "utf8"
);

describe("漫剧人物 3D 可选增强接线", () => {
  it("只在人物卡内出现，不新增顶级工作流阶段", () => {
    expect(WORKBENCH).toContain("data-manhua-asset-3d-row");
    expect(WORKBENCH).toContain('data-eligible={model3dEligibility.eligible ? "true" : "false"}');
    expect(WORKBENCH).toContain("3D 参考暂不可用");
    expect(WORKBENCH).toContain("model3dEligibility.reasonZh");
    expect(WORKBENCH).toContain("建立 3D 参考（可选）");
    expect(WORKBENCH).toContain("不影响默认出片");
    expect(WORKBENCH).not.toContain('id: "model3d"');
  });

  it("人物建模对所有登录用户开放（其余 3D 仍限管理员与监管），提交前二次确认成本与积分", () => {
    expect(CANVAS).toContain(
      'user?.role === "admin" || user?.role === "supervisor"'
    );
    expect(CANVAS).toContain("const canBuildManhua3d = Boolean(user?.id);");
    expect(CANVAS).toContain("onGenerateAsset3d={canBuildManhua3d ? generateManhua3dAsset : undefined}");
    expect(CANVAS).toContain("onSubmitAsset3dMultiview={canBuildManhua3d ? submitManhua3dMultiview : undefined}");
    expect(CANVAS).toContain("onGenerateSceneWorld={canUseManhua3d ?");
    expect(CANVAS).toContain("外部生成服务并产生实际调用成本");
    expect(CANVAS).toContain("submitManhua3dMutation.mutateAsync");
    expect(CANVAS).toContain("sourceVersion: eligibility.sourceVersion");
    expect(CANVAS).toContain("retryManhua3dMutation.mutateAsync");
    expect(WORKBENCH).toContain("重试建立 3D 参考");
  });

  it("积分标示与服务端扣费同一常量：单图 18、多视角 24，视角图另计", () => {
    const STUDIO = readFileSync(
      new URL("../components/canvas/Manhua3dModelStudio.tsx", import.meta.url),
      "utf8"
    );
    expect(MANHUA_3D_STANDARD_BUILD_CREDITS).toBe(18);
    expect(MANHUA_3D_DETAILED_BUILD_CREDITS).toBe(24);
    const confirmLine = CANVAS.split("\n").find(line => line.includes("张视角图提交多视角建模"));
    expect(confirmLine).toContain("视角图已在出图时按改图另行扣积分");
    expect(confirmLine).toContain("${MANHUA_3D_DETAILED_BUILD_CREDITS} 积分");
    expect(CANVAS).toContain("本次扣 ${MANHUA_3D_STANDARD_BUILD_CREDITS} 积分");
    expect(CANVAS).toContain('from "@shared/manhua3dPricing"');
    expect(STUDIO).toContain('from "@shared/manhua3dPricing"');
    expect(STUDIO).toContain("逐人扣 {MANHUA_3D_STANDARD_BUILD_CREDITS} 积分");
    expect(STUDIO).toContain("扣 ${MANHUA_3D_DETAILED_BUILD_CREDITS} 积分");
    expect(STUDIO).not.toContain("不扣用户积分");
  });

  it("重试确认框按原任务实际模式只显示一个价（服务端报价），不再同时写 18 与 24", () => {
    const retryLine = CANVAS.split("\n").find(line => line.includes("将重新建立当前人物的 3D 参考"));
    expect(retryLine).toBeTruthy();
    expect(retryLine).toContain("本次扣 ${retryCredits} 积分");
    expect(retryLine).not.toContain("MANHUA_3D_STANDARD_BUILD_CREDITS");
    expect(retryLine).not.toContain("MANHUA_3D_DETAILED_BUILD_CREDITS");
    expect(retryLine).not.toContain("多视角任务重试扣");
    expect(CANVAS).toContain("trpcUtils.manhua3d.retryQuote.fetch({ taskId: currentModel3d.taskId })");
    // 报价读不到就不弹确认、不提交，不拿猜的数扣
    expect(CANVAS).toContain("本次重试所需积分读取失败，未提交建模");
  });

  it("任务完成后同时写入 GCS 身份和预览地址，并支持刷新后续查", () => {
    expect(CANVAS).toContain("glbGcsUri: task.glbGcsUri || undefined");
    expect(CANVAS).toContain("glbUrl: task.glbUrl || undefined");
    expect(CANVAS).toContain("trpcUtils.manhua3d.getStatus.fetch");
    expect(CANVAS).toContain("applyManhua3dBinding(");
    expect(CANVAS).toContain("expectedTaskId");
    expect(WORKBENCH).toContain("<ModelViewer glbUrl={model3dPreview.url}");
  });

  it("已有 GLB 走用户隔离直传并由服务端登记，不触发 Tripo 建模", () => {
    expect(WORKBENCH).toContain("导入已有 GLB（免建模）");
    expect(WORKBENCH).toContain('accept=".glb,model/gltf-binary"');
    expect(CANVAS).toContain("assertValidManhuaGlbFile(file)");
    expect(CANVAS).toContain("uploadFileToSignedUrl");
    expect(CANVAS).toContain("importExistingManhua3dMutation.mutateAsync");
    expect(CANVAS).toContain("glbGcsUri: signed.gcsUri");
  });

  it("多视角重建的确认文案真实：不露供应商名，旧模型文件不覆盖", () => {
    const STUDIO = readFileSync(
      new URL("../components/canvas/Manhua3dModelStudio.tsx", import.meta.url),
      "utf8"
    );
    const confirmLine = CANVAS.split("\n").find(line => line.includes("张视角图提交多视角建模"));
    expect(confirmLine).toBeTruthy();
    expect(confirmLine).not.toMatch(/Tripo|WaveSpeed|H3/);
    expect(confirmLine).toContain("旧模型文件与其任务记录原样保留、不会被覆盖");
    expect(CANVAS).not.toContain("现有模型会被新模型替换，旧 GLB 仍保留在任务记录里");
    expect(STUDIO).not.toContain("提交多视角建模（扣积分）");
    expect(STUDIO).toContain("旧模型文件与任务记录原样保留，不覆盖");
  });
});

