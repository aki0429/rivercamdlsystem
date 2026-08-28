# Contributing / コントリビューション

RiverCam DL Systemへの改善提案を歓迎します。

## Issueを作成する前に

- 既存Issueに同じ内容がないか確認してください。
- 防災情報の正しさに関する問題では、発生日時、対象地域、参照した公式情報を記載してください。
- APIキー、Cookie、Webhook、個人情報、非公開URL、未修正の重大な脆弱性を公開Issueへ記載しないでください。
- セキュリティ問題は[`SECURITY.md`](SECURITY.md)の方法で非公開報告してください。

## 開発環境

```bash
git clone https://github.com/aki0429/rivercamdlsystem.git
cd rivercamdlsystem
cp config.example.json config.json
npm run check
```

実行にはNode.js 20以上、FFmpeg、Python 3が必要です。

## Pull Request

1. 変更目的を1つに絞ってください。
2. `npm run check`を実行してください。
3. 外部APIを増やす場合は、取得元、利用条件、タイムアウト、サイズ制限、アクセス頻度を明記してください。
4. UIへ外部由来文字列を表示するときは、`innerHTML`ではなく`textContent`等を使用してください。
5. 秘密情報、実運用データ、カメラ画像、生成動画、キャッシュをコミットしないでください。
6. 動作や設定が変わる場合はREADME等のMarkdownも更新してください。

## ライセンス

コントリビューションを提出すると、その内容を本プロジェクトのMIT Licenseの下で配布することに同意したものとして扱います。第三者コード・素材を追加する場合は、再配布可能であることを確認し、出所とライセンスを`THIRD_PARTY_NOTICES.md`へ追記してください。
