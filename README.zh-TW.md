# OpenClaw × Claude Agent SDK

[English](README.md) · [安裝](INSTALL.md) · [相容性與限制](docs/COMPATIBILITY.md)

這是一個**實驗性、原始碼優先**的接入：讓經修補的 OpenClaw 透過官方
Claude Agent SDK 執行，同時把對話紀錄、工具、權限、核准與最終回覆的控制權
留在 OpenClaw。

**不是 stock OpenClaw 裝上就能用的外掛，也不是 Anthropic／OpenClaw 官方產品。**

## 先看界線

- 需要本 repo 的 OpenClaw **2026.12.3 host patch**；版本號相同不代表具備必要能力。
- 實際 native 執行僅支援 **macOS Apple Silicon**。
- 固定 SDK **0.3.328**、native runtime **2.1.328** 與對應雜湊；不移除安全檢查來支援其他版本。
- 這份實作使用已存在的 native subscription login；沒有實作 API-key 路線。
- **技術可執行不等於取得產品整合授權。** Anthropic 對第三方產品提供 claude.ai
  登入／訂閱額度有限制；請先讀 [第三方授權與條款](THIRD_PARTY_NOTICES.md)。
  本 repo 不提供帳號、token、代付／轉售或已核准商用的保證。

## 包含什麼

- provider／模型目錄／native harness。
- 只使用 OpenClaw 已核准工具的 in-process MCP bridge。
- 對話歷史投影、帳號／來源／權限綁定的續接檢查。
- thinking effort、公開摘要、圖片投影、錯誤與取消處理。
- host patch、離線測試、安裝文件與明確列出的尚未驗收項目。

## 簡化安裝：固定版本入口

尚未公開發布的本機 **0.1.3** 候選外掛與可驗證一行指令，對應
[`v0.1.3-openclaw-2026.12.3`](https://github.com/JasperYang0609/openclaw-claude-agent-sdk/releases/tag/v0.1.3-openclaw-2026.12.3)。
請在該 release 發布後，使用發布說明或 `INSTALL-ONE-LINER.txt` 裡含固定 SHA-256
的指令；下載驗證後才執行，不使用 `latest` 或 `curl | sh`。

**stock OpenClaw 會停下來，不會被靜默修補。** 先由安裝擁有者透過原生 updater
準備指定 host；入口再檢查平台、版本、host 程式／公開宣告指紋與外掛雜湊，
經互動確認交給原生 installer，保留所有信任、權限與安全提示。
不自動改模型、登入、重啟；`--no-enable` 保留既有啟用政策，並不關閉原已啟用的外掛。

完整步驟與復原界線見 [INSTALL.md](INSTALL.md#prebuilt-release-three-deliberate-stages)。
預編包不是全面 live 驗收證明，也不是離線依賴全包；依賴仍由原生 installer 取得。

## 離線測試

使用 Node `>=24.16.0 <25` 或 `>=26.1.0`，以及 pnpm `11.24.0`、Python 3（release／archive fixtures）：

```sh
git clone https://github.com/JasperYang0609/openclaw-claude-agent-sdk.git
cd openclaw-claude-agent-sdk
pnpm install --frozen-lockfile --ignore-scripts
pnpm test
```

測試使用合成資料，不登入、不啟動 Gateway、不呼叫模型、不開啟付費用量。
請在沒有匯出 Anthropic／provider 憑證覆寫變數的乾淨開發環境執行。

安裝的 stock OpenClaw dev dependency 只供普通測試匯入，不包含這個外掛執行
所需的新 host contract。建置與安裝請照 [INSTALL.md](INSTALL.md)，不要直接改正式服務。

## 尚未全面驗收

本次 OpenClaw 2026.12.3 相容修復保留 SDK 0.3.328／native 2.1.328 的 privacy
與安全檢查，仍是離線候選；尚未部署或完成真實帳號、對話與工具驗收。舊版的實際執行證據不會自動成為新版通過證明；Pro/Max 身分等值檢查
仍採 fail-closed，不接受未證實的方案顯示名稱別名。

Fable 仍有帳號額度／付費限制，不能宣稱可用。輸入中提示、各種公開思考摘要、
真人核准／拒絕／取消、原始圖片 bytes、長對話與重啟續接，也尚未全部完成實際
驗收。模型出現在選單上，不代表帳號一定可用；離線測試通過不等於正式環境全數過關。

完整說明：[docs/COMPATIBILITY.md](docs/COMPATIBILITY.md)。

## 授權

本專案原創程式採 [MIT](LICENSE)。OpenClaw patch 保留其上游 MIT notice。
Claude SDK／native binary 及其他依賴仍受各自授權與條款約束；沒有把整套依賴
重新宣稱為 MIT，也沒有隨 repo 發布 vendor binary 或私人開發紀錄。
