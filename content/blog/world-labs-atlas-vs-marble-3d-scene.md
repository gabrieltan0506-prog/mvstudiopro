---
title: World Labs Atlas（新一代世界模型）对比 Marble：同一张书房图，3D 场景细节差多少
description: 用同一张书房参考图，分别用 World Labs Marble 和 Atlas（新一代世界模型）生成 3D 场景，同机位截图对照：还原度、近看细节、背面补全、耗时。文内两个场景都可以直接拖动旋转。
keywords: World Labs Atlas,Marble,世界模型,图生3D场景,3D高斯,Gaussian Splatting,Marble停服,Atlas和Marble区别,AI漫剧场景
date: 2026-12-22
cover: /blog-assets/atlas-vs-marble-3d-world/overview.jpg
---

# World Labs Atlas（新一代世界模型）对比 Marble：同一张书房图，3D 场景细节差多少

> 先说结论：**原图里看得见的地方，Atlas 赢得很明显**，台灯、绿植、二楼栏杆都还在，凑近看也不糊。**原图里看不见的地方，Marble 反而更干净**，转身有完整的房间。代价是 Atlas 慢得多，这一单跑了约 20 分钟。

Marble 要停了。[2027 年 1 月 8 日起](https://radiancefields.com/world-labs-will-discontinue-marble-on-january-8-2027)，Marble 和它的 API 都不能再用，官方让大家改用 Atlas（新一代世界模型）。我们的漫剧场景一直用 Marble 搭，换之前得先弄清楚一件事：换过去，画面到底是变好还是变差？

所以拿一个 10 月份用 Marble 建好的书房，把**当时那张原图**原封不动交给 Atlas，再建一次。

## 原图长这样

![书房参考图：左侧高窗、整面书架、书桌、黄铜台灯和绿色椅子](/blog-assets/atlas-vs-marble-3d-world/source.jpg)

选它是因为难：整面书架全是小物件，木地板有光影，桌椅有前后遮挡。哪里糊了、哪里编了，一眼能看出来。

## 先自己转转看

点一下载入，拖动环顾四周，滚轮（手机双指开合）往前走。每个约 30 MB，手机上建议连 Wi-Fi。

**Marble**

<div class="world-embed"><iframe src="/embed/world/marble-study-full-1018" title="Marble 生成的书房，可旋转 3D 场景"></iframe></div>

**Atlas（新一代世界模型）**

<div class="world-embed"><iframe src="/embed/world/atlas-study-1221" title="Atlas 生成的书房，可旋转 3D 场景"></iframe></div>

## 正面看：Atlas 更像原图

![同一视角对比：左 Marble，右 Atlas](/blog-assets/atlas-vs-marble-3d-world/overview.jpg)

对着原图找不同，Marble 改了不少东西：

- 桌上的黄铜台灯没了，只剩一根细细的东西立着
- 窗边那盆橄榄树变成了棕榈
- 头顶多出一片原图没有的白色天花板

Atlas 这边，台灯、橄榄树、二楼栏杆、架子上垂下来的藤，都对得上。

## 走近书桌看：差距最大的一张

![书桌近景对比：左 Marble，右 Atlas](/blog-assets/atlas-vs-marble-3d-world/desk.jpg)

Marble 的桌面是一片糊的棕色，桌上的东西认不出是什么。Atlas 能看清木纹、桌垫的边、笔筒里的笔，椅背的拉扣也在。

不过 Atlas 也有破绽：换到侧面看，那盏台灯会出现重影，像两盏叠在一起。

## 绕到书桌后面：原图拍不到的地板

![后排书架近景对比：左 Marble，右 Atlas](/blog-assets/atlas-vs-marble-3d-world/back-shelf.jpg)

被书桌挡住的那块地板，原图里没有。Marble 留下一片模糊，Atlas 补得比较完整，书脊也还能一本本分开。

## 转过身去：这一局 Marble 赢

![背面对比：左 Marble，右 Atlas](/blog-assets/atlas-vs-marble-3d-world/behind.jpg)

身后完全是原图没拍到的地方，两边都是凭空补的。Marble 补出了另一扇门、一条走廊和一排摆件，干净完整。Atlas 补的书架有好几处糊成一团。

这里要说句公道话：我们给 Atlas 设的补拍视角集中在正前方，没有专门让它往后看。多给几张不同方向的参考图，背面应该会好一些，这次没有测。

## 放在一起看

| 看什么 | Marble | Atlas（新一代世界模型） |
|---|---|---|
| 和原图像不像 | 大布局对，小物件会换掉 | 明显更像 |
| 凑近看 | 桌面、摆件发糊 | 木纹、书脊看得清 |
| 被挡住的地方 | 有模糊块 | 补得较完整 |
| 背后 | 干净、完整 | 有糊块 |
| 窗外风景 | 一般 | 一般，像隔着磨砂玻璃 |
| 点数 | 192 万 | 200 万 |
| 建一个要多久 | 通常几分钟 | 这一单约 20 分钟 |

两边用的都是完整版点云，点数接近，差别不是压缩造成的。

## 那我们怎么用

- **镜头朝着原图方向拍的戏**，比如对话、走近、推镜，Atlas 更合适，人物凑近背景也不露馅。
- **要转一整圈的镜头**，先准备多个方向的参考图，别指望一张图补出整个房间。

还有一条提醒给正在用 Marble 的人：账号和场景都不会自动搬到 Atlas。官方说场景文件的直链只留到 2027 年 2 月 28 日，想留的趁早下载。

## 这次测试的边界

只测了一个室内场景。Atlas 只出了一次，没有挑片；Marble 用的是 10 月当时的成品。户外、夜景、有人物的画面，结果可能不一样。截图都在浏览器里实时渲染，两边是同一套播放器、同样的画幅；因为两个场景的原点和大小不同，机位是按画面内容对齐的，不是同一组坐标。

## 常见问题

**Marble 什么时候停止服务？**

2027 年 1 月 8 日。之后不能再新建、打开或下载，API 也会失败；已有文件的直链保留到 2027 年 2 月 28 日。

**Atlas 是 Marble 的升级版吗？**

不是在 Marble 里点一下升级。Atlas 是 World Labs 的新一代世界模型，要另外开账号、用新的 API，Marble 的账号、场景和额度都不会转过去。

**Atlas 生成的 3D 场景一定比 Marble 好吗？**

不一定。我们这一组里，原图拍得到的部分 Atlas 明显更好；原图拍不到的背面，Marble 更干净。

**只有一张图，能生成可以走动的 3D 场景吗？**

可以，这篇里两个场景都只用了一张图。但离原图视角越远，内容越是模型自己补的，出错也越多。

**用 Atlas 建一个 3D 场景要多久？**

我们这一单正式档约 20 分钟，其中大部分时间花在重建点云上。
