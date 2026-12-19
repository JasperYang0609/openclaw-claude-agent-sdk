# OpenClaw × Claude Agent SDK

> **OpenClaw 2026.12.15：** 請參閱[配套原始碼候選版](compat/2026.12.15/README.md)。需要配套的主程式修補；下方 0.1.5 正式版及安裝器僅適用於 2026.12.3。

[English](README.md) · [完整安裝](INSTALL.md) · [相容性](docs/COMPATIBILITY.md) · [驗證範圍](docs/VERIFICATION.md)

透過官方 Claude Agent SDK 執行，對話、工具、權限、核准及最終回覆仍由 OpenClaw 管理。**這是社群整合，不是 Anthropic／OpenClaw 官方產品。**

## 使用完整配套的 0.1.5

[下載 v0.1.5-openclaw-2026.12.3](https://github.com/JasperYang0609/openclaw-claude-agent-sdk/releases/tag/v0.1.5-openclaw-2026.12.3)。使用同一版的完整核心、外掛與安裝器；支援路徑不需要自行寫 patch、編譯或修改程式。不要混用舊 0.1.2／0.1.4 安裝器與核心。

- **平台：macOS Apple Silicon**。Windows、Linux、Intel Mac 尚不支援實際執行。
- **核心：OpenClaw 2026.12.3＋35632c9 修補版**。官方原版同版本號也不等效，不保證較新版本可用。
- **驗證工具組：Node 24.22.3／npm 11.19.1**。Runtime 可接受的 Node 範圍，不等於每個 npm 版本產生的安裝格式都已驗證。
- **固定 SDK 0.3.328／native 2.1.328**；需已有合資格的原生 Claude Pro／Max 登入，不提供 API-key 路線或共用憑證。

### 正常安裝流程

- 依 [INSTALL.md](INSTALL.md#prebuilt-release-three-deliberate-stages)，先透過 OpenClaw 原生 updater 安裝 release 附的固定核心；保留原生備份、擁有者、授權及重啟確認。
- 在終端機執行該 release 的固定雜湊 setup 入口。安裝器核對實際服務核心、確認安裝／啟用／必要的舊版替換，並檢查指定 agent 的模型選單。
- 完成後，在聊天選擇 Claude。預設模型與 fallback 不會被偷偷改掉。尚未登入或帳號無權使用時會明確說明，不要求使用者改程式繞過檢查。

安裝器不自行換核心、登入、購買額度或送出模型請求。第一次登入及原生授權仍須本人完成；「安裝完可用」不等於任何平台或帳號都能零確認使用。

## 實際驗證與限制

維護者環境已驗證配套核心的 Sonnet 4.6 首答及同對話續接，以及 **Opus 5.5／Sonnet 5.5／Haiku 5.5** 各一次真實短回覆，無 fallback。舊型號 ID 保留；Fable 5.2 未加入／啟用／試跑，避免未授權的額外費用。

公開版安裝與回歸證據見 [VERIFICATION.md](docs/VERIFICATION.md)。並非所有工具、真人核准／取消、原圖、長對話、重啟續接與未來版本都已全面驗收。模型出現在目錄不代表帳號必然有權限或額度。

## 條款與授權

**技術可執行不等於取得第三方訂閱登入的產品整合授權。** 請先讀 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。本 repo 不提供帳號、token、轉售或已核准商用的保證。

原創程式採 [MIT](LICENSE)；OpenClaw、Claude SDK／native runtime 與其他依賴保留各自授權。開發者的離線測試及原始碼建置見英文文件；一般使用者不需要自行編譯。
