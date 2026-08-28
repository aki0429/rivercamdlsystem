# Third-Party Notices / 第三者に関する表示

本リポジトリの[`LICENSE`](LICENSE)（MIT License）は、RiverCam DL System独自のソースコードに適用されます。以下の第三者成果物、外部データ、外部サービスには、それぞれの権利者の条件が適用されます。

## Noto Sans CJK JP Regular

動画・GIFへ日本語の提供元表示と地点情報を描画するため、次のフォントを同梱しています。

- ファイル: `assets/NotoSansCJKjp-Regular.otf`
- Font name: Noto Sans CJK JP Regular
- Upstream: <https://github.com/notofonts/noto-cjk>
- Upstream file: <https://github.com/notofonts/noto-cjk/blob/main/Sans/OTF/Japanese/NotoSansCJKjp-Regular.otf>
- License: SIL Open Font License 1.1
- ライセンス全文: [`assets/LICENSE-NOTO-CJK.txt`](assets/LICENSE-NOTO-CJK.txt)
- Git blob SHA-1: `f56224957fb13a81b4c14bac34f2f058a017f9fb`
- SHA-256: `68a3fc98800b2a27b371f2fb79991daf3633bd89309d4ffaa6946fd587f375b5`

フォントはRiverCam DL SystemのMIT License対象ではありません。フォントを再配布・改変する場合はSIL Open Font License 1.1に従ってください。

フォント内の著作権情報には、AdobeおよびGoogleの表示が含まれています。NotoはGoogle LLCの商標です。本プロジェクトはGoogle、Adobe、Notoプロジェクトから承認・保証されたものではありません。

## 気象庁の防災気象情報

本アプリは実行時に、気象庁の公開情報を取得します。データ自体を本リポジトリへ同梱していません。

主なエンドポイント：

- `https://www.jma.go.jp/bosai/common/const/area.json`
- `https://www.jma.go.jp/bosai/warning/data/r8/map.json`

利用時は最新の条件を確認してください。

- [気象庁ホームページについて](https://www.jma.go.jp/jma/kishou/info/coment.html)

本アプリ内の警報レベル分類は表示・記録用の独自処理であり、気象庁による公式判定ではありません。

## 国土交通省「川の防災情報」・河川カメラ画像

本アプリは実行時に国土交通省の公開する河川カメラ情報・画像へアクセスします。画像やデータ自体を本リポジトリへ同梱していません。

主なアクセス先：

- `https://www.river.go.jp/`
- `https://cam.river.go.jp/`
- `https://www.river.go.jp/kawabou/file/files/master/obs/scam/`

利用時は最新の条件を確認してください。

- [川の防災情報](https://www.river.go.jp/portal/)
- [利用条件](https://www.river.go.jp/kawabou/pc/riyoujyouken)

生成したMP4/GIFには「提供：国土交通省」と地点情報を表示します。この表示は、アプリ本体の作者クレジットとは別の、画像提供元に関する表示です。画像を利用・加工・公開する権利を自動的に付与するものではありません。

## カメラインデックス

既定設定では、カメラ一覧の取得に次の設定可能なURLを利用します。

- `https://tool.ikunocam.net/rivercam/camera_index.json`

このサービスのデータや可用性はRiverCam DL SystemのMIT Licenseおよび保証の対象外です。運用者は`config.json`の`rivercamBaseUrl`で互換性のある取得元へ変更できます。

## FFmpeg・Node.js・Python

本アプリはシステムにインストールされたFFmpeg、Node.js、Python 3を呼び出します。これらの実行ファイルをリポジトリへ同梱していません。それぞれの配布元・ビルド構成に応じたライセンスが適用されます。
