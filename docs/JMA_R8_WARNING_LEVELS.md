# 気象庁・令和8年新体系のレベル判定仕様

## 対象

RiverCam DL Systemは、令和8年（2026年）5月29日に運用開始された新たな防災気象情報のうち、市区町村単位の大雨と土砂災害を監視します。

取得先：

```text
https://www.jma.go.jp/bosai/warning/data/r8/map.json
```

分類実装のバージョン：

```text
jma-r8-levels-2026-05
```

## 名称とレベル

新体系では、情報名称自体にレベルが付記されます。

| レベル | 大雨 | 土砂災害 |
|---:|---|---|
| 2 | レベル2大雨注意報 | レベル2土砂災害注意報 |
| 3 | レベル3大雨警報 | レベル3土砂災害警報 |
| 4 | レベル4大雨危険警報 | レベル4土砂災害危険警報 |
| 5 | レベル5大雨特別警報 | レベル5土砂災害特別警報 |

「土砂災害警戒情報」は令和8年5月29日に廃止されました。現行のレベル4情報は「レベル4土砂災害危険警報」です。両者を併記したり、廃止済み情報を現行名称として扱ったりせず、実装ではR8電文に明記された現行レベルだけを使用します。

## JSONの判定箇所

`warning.class20Items[].kinds[].properties[]`のうち、次の`type`だけを対象とします。

| `properties[].type` | 分類 |
|---|---|
| `大雨浸水危険度` | 大雨 |
| `土砂災害危険度` | 土砂災害 |

次のような対象外プロパティは無視します。

- `雷危険度`
- `濃霧危険度`
- `高潮危険度`
- その他、大雨浸水・土砂災害以外の危険度

## コードの対応

`significancyPart.locals[].code`および`criteriaPeriod.locals[].code`を次のように読みます。

| コード | レベル | 種別名 |
|---:|---:|---|
| `21` | 2 | 注意報 |
| `31` | 3 | 警報 |
| `41` | 4 | 危険警報 |
| `51` | 5 | 特別警報 |

`sentence`に「警戒レベル４相当」のような記載がある場合も、NFKC正規化後の数字を補助的に読み取ります。コードと文章の両方がある場合は高い方を採用します。

## 現在レベルと予測レベル

- `significancyPart`：現在の危険度
- `criteriaPeriod`：今後その危険度に達すると予測される期間

両者を混同しないよう、次のフィールドへ別々に保存します。

```json
{
  "rainCurrentLevel": 0,
  "rainForecastLevel": 0,
  "landslideCurrentLevel": 3,
  "landslideForecastLevel": 4
}
```

発表中の情報名と`rainLevel`または`landslideLevel`には、現在値である`significancyPart`だけを使用します。予測値を現在の情報名へ繰り上げません。上の例では次のようになります。

```json
{
  "level": 3,
  "label": "レベル3土砂災害警報",
  "landslideLevel": 3,
  "landslideCurrentLevel": 3,
  "landslideForecastLevel": 4
}
```

画面では予測を補足し、`レベル3土砂災害警報（土砂災害 現在L3→予測L4）`のように表示します。これは、現行実電文および気象庁の公式サンプルに存在する「現在コード31、今後の時間帯コード41」の情報名がレベル3土砂災害警報であることに対応します。

## 複数情報の同時発表

大雨と土砂災害が同時に存在する場合は、それぞれを独立に判定して併記します。

例：

```text
レベル3大雨警報・レベル4土砂災害危険警報
```

地域全体の`level`には両者の高い方を使用します。

## 解除の扱い

`status`が次のいずれかに該当する要素は、プロパティ内にコードが残っていても判定対象外です。

- `解除`
- `発表警報・注意報はなし`

## 旧仕様を使用しないこと

以下はR8レベルの判定に使用しません。

- 旧警報コード`10`、`03`、`33`、`49`
- 令和8年5月29日に廃止された旧情報の名称
- `warning.name`や`warning.status`からの名称推定
- 大雨・土砂災害以外の危険度

これにより、新旧電文仕様が混在して誤分類されることを防ぎます。

## ログ互換性

旧版が記録した`Main/warning-log.json`は削除しません。新しいエントリーには次を記録します。

```json
{
  "classificationVersion": "jma-r8-levels-2026-05"
}
```

Web API `/api/warnings`は、新しい分類バージョンのエントリーだけを返します。旧履歴はファイル内に保存されたままですが、現行分類の履歴と同じ画面には混在しません。

## 公式資料

- [新たな防災気象情報について（令和8年〜）](https://www.jma.go.jp/jma/kishou/know/bosai/keiho-update2026/index.html)
- [気象庁の用語：特別警報、危険警報、警報、注意報](https://www.jma.go.jp/jma/kishou/know/yougo_hp/keihou.html)
- [電文関係、技術資料等](https://www.jma.go.jp/jma/kishou/know/bosai/keiho-update2026/tech-info/index.html)
- [気象警報・解説情報XML電文概要資料](https://www.jma.go.jp/jma/kishou/know/bosai/keiho-update2026/tech-info/pdf/techinfo_outline.pdf)
- [大雨の公式サンプル電文](https://www.jma.go.jp/jma/kishou/know/bosai/keiho-update2026/tech-info/zip/20260323_sample_timeline_heavyrain.zip)
- [土砂災害の公式サンプル電文](https://www.jma.go.jp/jma/kishou/know/bosai/keiho-update2026/tech-info/zip/20260323_sample_timeline_landslide.zip)

## 注意

レベル情報は避難行動を支援する情報ですが、本システムは非公式です。取得遅延、通信障害、仕様変更、実装不具合があり得ます。避難判断には気象庁、自治体等の公式情報を必ず確認してください。
