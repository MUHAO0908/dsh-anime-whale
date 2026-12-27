<div align="center">
  <img src="assets/icon-180.png" width="132" height="132" alt="对话框鲸鱼宠物图标" />
  <h1>对话框鲸鱼宠物</h1>
  <p><strong>Whale in the Chat Box</strong> · 一只住在输入框上沿的手绘鲸鱼宠物</p>
  <p><code>dsh-anime-whale</code> · v2.0.1 · DSH Bundle · MIT</p>
</div>

![鲸鱼跃出水面，张口接住小鱼](assets/screenshots/01-leap-and-catch.png)

## 中文

把对话框上沿变成一小片海。空白新对话里，细薄的蓝色水波沿着输入框上边缘缓缓起伏；点击右上角小鱼按钮，一条小鱼会立刻从按钮处被抛出。蓝鲸跃出水面，沿着弧线追逐鱼的位置，在接住时张开嘴，然后落回水里——只留下几颗轻巧的小水珠。

### 特性

- **只属于空白新对话**：已有消息的对话不会出现鲸鱼、水波或按钮；没有定时自动跃出，不会突然打扰工作。
- **常驻但不吵闹**：前、后两层半透明微波有呼吸般的起伏，始终贴着输入框上沿。
- **点击即抛，支持并发**：一次点击消耗一条鱼食并立刻产生一条鱼，不等网络、不等上一条结束；乱序回包也不会让库存多扣或少扣。
- **三档鱼 × 三档鲸鱼**：小鱼、中鱼、大鱼随机出现；越大的鱼引出越大的鲸鱼、越高的跃起。方向、抛射角度、腾跃高度和落水点都有变化。
- **有表情的接鱼**：鲸鱼在接住鱼前自然张嘴，露出暖色口腔与舌面；鱼没入嘴里后合上，继续自由落体式下落。
- **真实克制的水面**：常驻细波、落水时才会出现的少量折射水珠；没有喷泉、粒子光束、光柱或彩带。
- **Token 换鱼食**：每累计 1,000,000 个提供方上报的 Token 自动获得 1 条鱼食。库存保存在本机，重启后仍在；显示的进度线会随账号 Token 用量增长。
- **原生感设置**：`设置 → 鲸鱼动画` 可调基础鲸鱼大小（35%–120%，默认 60%），自动保存、实时生效。
- **零运行时依赖**：Host 端只用 Node 内置模块；浏览器端用 Canvas 2D 和宿主提供的 React，不需要外部服务、遥测或网络请求。

### 使用

1. 在 **dsh-market / DSH 插件市场** 搜索 **对话框鲸鱼宠物**，或通过 npm 包名 `dsh-anime-whale` 安装并启用。
2. 新建一个**空白新对话**。
3. 看水面微波，然后点击输入框右上角的**小鱼按钮**；可连续点击。鱼按钮上方的数字是当前鱼食库存，下方细线是本轮 Token 进度。
4. 想调整鲸鱼体型：打开 `设置 → 鲸鱼动画`，或展开左侧鲸鱼动画条目的滑杆。

> 兼容的 DSH 版本范围为 `^0.3.0-rc.5 || ^0.4.0-rc.1`；完整用法、隐私说明与已知边界见本页下文及「已知边界」。

### 更多截图

| 常驻水波 | 多条鱼同时出现 |
| --- | --- |
| ![水面常驻微波](assets/screenshots/02-waterline-ripples.png) | ![多条鱼与多只鲸鱼](assets/screenshots/03-multiple-fish.png) |

实机界面（DSH 0.3.0-rc.5，已裁去侧栏中的私人会话）：输入框上沿的常驻水波与右上角的原生风格小鱼按钮。

![实机界面：水面微波与小鱼库存按钮](assets/screenshots/04-native-feed-button.png)

---

## English

**Whale in the Chat Box** is a small hand-drawn whale pet for DeepSeek Harness. It lives on the top edge of the blank-chat composer. Gentle transparent water ripples roll along that edge; clicking the round fish button at the upper right immediately tosses a fish. The whale leaps in a free-fall arc toward the fish, opens its mouth to catch it, then returns to the surface with only a few tiny translucent droplets.

### Highlights

- **Blank chats only.** No automatic timed breaches. Existing conversations stay completely untouched.
- **Always-alive waterline.** Two subtle translucent layers of water ripple continuously above the composer.
- **Instant, concurrent feeding.** One click consumes one stored fish and spawns it immediately, without waiting for previous animations or network acknowledgement. Up to all stock can be used as food; concurrent fish each get their own trajectory and catch.
- **Three fish sizes, three whale sizes.** Larger fish call up a larger, higher-jumping whale. Direction, toss angle, peak height and catch point vary.
- **An expressive catch.** The whale opens its mouth before the catch, closes it afterwards, and falls back under gravity.
- **Quiet, physical-looking details.** Tiny refractive droplets at entry and exit, small mouth, soft belly furrows — no confetti, beams or fireworks.
- **Token-earned fish stock.** Every 1,000,000 provider-reported tokens (input, cached input, cache write, output) earns one fish. The durable local balance and progress bar are shown on the icon. Spending is local and does not depend on a current balance.
- **Native-feeling settings.** `Settings → Whale animation` adjusts the base whale size from 35% to 120% (default 60%). Changes persist and apply live.
- **No external network or telemetry.** The host uses only Node built-ins and persists the food ledger at `~/.dsh/anime-whale/ledger.v1.json`.

### Use

Install **Whale in the Chat Box** from dsh-market (package: `dsh-anime-whale`), enable it, and open a new empty chat. Click the small fish icon at the top right of the composer to feed the whale; click repeatedly to feed a shoal. All four usage buckets count toward fish food. There is no audio.

Compatibility: DSH `^0.3.0-rc.5 || ^0.4.0-rc.1`.

---

## 发布与素材 / Publishing & artwork

- **Market display name / 市场名称**: 对话框鲸鱼宠物 (English: Whale in the Chat Box)
- **Package / 包名**: `dsh-anime-whale` · v2.0.1 · public
- **dsh-market category**: `fun`
- **Icon**: [assets/icon-180.png](assets/icon-180.png) (180×180 RGBA PNG); monochrome vector inside DSH uses the same original mark.
- **Screenshots**: [screenshots.json](screenshots.json) declares three 1321×821 real-render captures: catch, idle ripples, concurrent feeding.
- **Artwork**: original SVG whale mark, gradient app tile and screenshots created for this project. No third-party images or AI-generated branded assets are included. Code and artwork are MIT licensed.
- **Registry entry**: `awesome-dsh-plugin/awesome-dsh-plugin` → `data/plugins/MUHAO0908__dsh-anime-whale.yml`.

## 开发与测试 / Development

```sh
node build-client.mjs
node tools/test-hero-gate.cjs
node tools/test-physics.cjs
node tools/test-feed-controls.cjs
```

- `src/art.js` — illustrated whale, pose/free-fall/fish animation, fine beads, open mouth.
- `src/wrapper.js` — DSH slot wiring, continuous waterline, native-style circular feed control, size settings.
- `src/water.js` — optional earlier spray study, **not loaded** by `build-client.mjs` or the shipped plugin.
- `index.js` — host ledger, token accounting, atomic feed API.
- `build-client.mjs` writes the self-contained `client.js` consumed by DSH.

Regression suites cover: blank-only injection; proportions and both leap directions per fish tier; exact catch-plan geometry; held mouth with clean close; continuous wave amplitudes; synchronous optimistic feeding, concurrent clicks and out-of-order acknowledgements.

## 已知边界 / Known limits

- 仅在空白新对话显示，不提供音频；喂食必须由你点击，不自动循环。 / Blank chats only, no audio, strictly click-triggered feeding.
- Token 由 DSH 提供方用量事件计量；没有用量上报的会话不会凭空产生鱼食。 / Requires provider-reported usage events.
- 由本地 DSH 0.3.0-rc.5 与 0.4.0-rc.1 实际界面验证；未来主版本若更换客户端插槽，可能需要适配。 / Verified on DSH 0.3.0-rc.5 and 0.4.0-rc.1.

MIT © 2026 MUHAO0908
