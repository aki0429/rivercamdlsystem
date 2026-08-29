# Architecture / 構成

## 概要

RiverCam DL Systemは、外部データを取得するNode.jsプロセス、ローカルファイル、ブラウザ画面、FFmpeg/Pythonによる一時的な書き出し処理で構成されます。データベースや外部npmパッケージは使用しません。

```text
気象庁 area.json / warning map.json
                │
                ▼
        Node.js HTTP server ───── Main/status.json
                │                 Main/warning-log.json
                │
河川カメラ情報 ─┼────────────── cache/camera-master.json
現在・履歴画像 ─┤
                │
                ├── /api/* ── ブラウザ画面
                │
                └── 一時JPEG ── FFmpeg ── MP4/GIF ── ZIP
                                    ▲                  │
                                Noto font          ダウンロード後削除
```

## ソース構成

```text
src/
  index.js          HTTPサーバー、外部取得、警報監視、画像・動画・ZIP処理
  core.js           設定、HTTP JSON取得、並列数制御、警報分類、原子的JSON保存
  build-index.js    旧形式の保存画像インデックス生成
public/
  index.html        メイン画面
  app.js            カメラ検索、警報ログ、履歴確認、書き出しUI
  style.css         共通スタイル
  slideshow-export.* 選択カメラの一括書き出し画面
assets/
  NotoSansCJKjp-Regular.otf  FFmpegの日本語クレジット描画用フォント
```

## 起動シーケンス

1. `RECORDER_CONFIG`または`config.json`を読み込む
2. 設定ファイルが存在しない場合は`config.example.json`を使用する
3. `Main/`を作成する
4. 既存の警報ログを読み込む
5. HTTPサーバーを設定されたhost/portで起動する
6. 気象庁の地域マスターと河川カメラマスターを更新する
7. 警報を取得して状態・変化ログを保存する
8. 設定間隔で警報監視とカメラマスター更新を繰り返す

## 警報データ

`currentWarnings()`は気象庁R8形式の`class20Items`を市区町村コードごとにまとめます。`warningDetails()`は令和8年5月29日運用開始の新体系に従い、次のプロパティだけを判定します。

- `大雨浸水危険度`
- `土砂災害危険度`

`significancyPart.locals[].code`を現在レベル、`criteriaPeriod.locals[].code`を予測レベルとして読み、`21 / 31 / 41 / 51`をレベル`2 / 3 / 4 / 5`へ直接対応させます。旧警報コードや旧情報名によるフォールバック判定は行いません。

発表情報の名称と`level`は現在値（`significancyPart`）だけで決定します。予測値（`criteriaPeriod`）は現在情報を繰り上げず、次の内訳として別に残します。

- `rainCurrentLevel` / `rainForecastLevel`
- `landslideCurrentLevel` / `landslideForecastLevel`
- `classificationVersion: "jma-r8-levels-2026-05"`

警報ログは、分類バージョン・対象地域・レベル・表示名から作る署名が前回から変わった場合だけ追加されます。30日より古いログは次のポーリング時に削除されます。旧分類の履歴はJSONファイル内に保持しますが、現行APIでは新分類バージョンの履歴だけを返します。

詳細は[`JMA_R8_WARNING_LEVELS.md`](JMA_R8_WARNING_LEVELS.md)を参照してください。

## カメラマスター

軽量なカメラインデックスを取得後、国土交通省の観測所マスターから都道府県、市区町村、河川名、現在画像URLを補完します。結果は`cache/camera-master.json`へ保存し、次回以降に再利用します。

国土交通省の市区町村コードと気象庁のコード体系が異なるため、都道府県コードと正規化した市区町村名を使って対応付けます。

## 過去画像

指定日時を日本時間の`YYYYMMDDHHmm`形式へ変換し、カメラごとの履歴画像を取得します。

制限：

- 過去30日まで
- 指定期間は最大30日
- 間隔は5、10、30、60分
- 単一カメラの最大候補数8,640枚
- 一括処理は最大100カメラ
- 一括処理量は最大20,000カメラ・時点
- 再生速度は1～10枚/秒

## 書き出し

1. OSの一時ディレクトリを作成
2. 利用可能なJPEGを取得
3. 連番ファイルとして一時保存
4. FFmpegでMP4またはGIFへ変換
5. Notoフォントで提供元・地点情報を描画
6. 複数カメラの場合はPython標準ライブラリ`zipfile`でZIP化
7. HTTPレスポンスとして配信
8. 一時ファイルを削除

バックグラウンド書き出しジョブはメモリ上の`Map`で管理するため、プロセス再起動時に失われます。完成ファイルとジョブは2時間後の定期処理で削除されます。

## 信頼境界

- 気象庁・国土交通省・設定されたカメラインデックスは外部入力
- カメラ名、地域名、画像、JSONは信頼せずに扱う必要がある
- ブラウザからの日時、カメラID、形式、件数は入力検証を行う
- 動画変換は高負荷処理のため、外部公開時にはアプリ外で認証・レート制限が必要
- `config.json`、実行時データ、一時ファイルは公開リポジトリ・静的配信の対象外

詳細は[`../SECURITY.md`](../SECURITY.md)を参照してください。
