# 外部素材の記録

| ファイル | 内容 | 作者 | 配布元 | ライセンス |
| :--- | :--- | :--- | :--- | :--- |
| `public/models/zombie.glb` | ANM-01 のゾンビ（骨・アニメーション付き） | David Glynch | https://sketchfab.com/3d-models/zombie-6ff73b06cf63405d9557720c78cf5e0c | SKETCHFAB Standard（https://sketchfab.com/licenses） |
| `public/models/newscaster.glb` | ニュースキャスター（骨・表情付き） | 素体・骨格・表情・服・靴・歯・舌: MakeHuman / MPFB2（Data Collection AB、Joel Palmius、Jonas Hauquier ほか）、表情の一部: Mika Suominen（faceunits01） | PyPI `anny` 0.6.2、npm `ara3d-data` 1.4.0 に同梱のデータ | CC0 1.0 |
| `public/models/turning_man.glb` | 振り向く人物（骨・表情・アニメーション付き） | 素体・骨格・表情・服・靴・歯・舌: MakeHuman / MPFB2（Data Collection AB、Joel Palmius、Jonas Hauquier ほか）、表情の一部: Mika Suominen（faceunits01） | PyPI `anny` 0.6.2、npm `ara3d-data` 1.4.0 に同梱のデータ | CC0 1.0 |
| `public/models/pale_figure.glb` | 顔のない白い人影（骨・表情・アニメーション付き） | 素体・骨格: MakeHuman / MPFB2（Data Collection AB、Joel Palmius、Jonas Hauquier ほか） | PyPI `anny` 0.6.2 に同梱のデータ | CC0 1.0 |
| `public/models/door_intruder.glb` | 玄関からの侵入者（骨・表情・アニメーション付き） | 素体・骨格・表情・ズボン・靴・歯・舌: MakeHuman / MPFB2（Data Collection AB、Joel Palmius、Jonas Hauquier ほか）、表情の一部: Mika Suominen（faceunits01） | PyPI `anny` 0.6.2、npm `ara3d-data` 1.4.0 に同梱のデータ | CC0 1.0 |
| `public/models/sign_worker.glb` | 看板の作業員（骨・アニメーション付き） | 素体・骨格・靴の原型: MakeHuman / MPFB2（Data Collection AB、Joel Palmius、Jonas Hauquier ほか）、ヘルメットの文字の書体: Noto Sans JP（The Noto Project Authors） | PyPI `anny` 0.6.2、npm `ara3d-data` 1.4.0 に同梱のデータ、npm `@expo-google-fonts/noto-sans-jp` 0.4.4 | CC0 1.0（書体は SIL OFL 1.1。文字を絵として焼き込んだだけで、書体データは含まない） |
| `public/models/hanging_shade.glb` | 逆さの影（骨・表情・アニメーション付き） | 素体・骨格・表情・歯: MakeHuman / MPFB2（Data Collection AB、Joel Palmius、Jonas Hauquier ほか）、表情の一部: Mika Suominen（faceunits01） | PyPI `anny` 0.6.2、npm `ara3d-data` 1.4.0 に同梱のデータ | CC0 1.0 |

`zombie.glb` の作者・配布元・ライセンスは、ファイルに埋め込まれた情報の転記。素材単体の再配布を避けるため、このリポジトリには含めていない（無い場合はコードで作った仮モデルで動く）。

`newscaster.glb`・`turning_man.glb`・`pale_figure.glb`・`door_intruder.glb`・`sign_worker.glb`・`hanging_shade.glb` は、上の CC0 素材を加工して作ったもの。顔立ち・姿勢・肌の細部・髪・眉・まつ毛・目・生地の模様はコードで生成した。`turning_man.glb` のコートの裾とアニメーション、`pale_figure.glb` の頭・着物・アニメーション、`door_intruder.glb` の雨合羽・鍵・アニメーション、`sign_worker.glb` の作業着・反射ベスト・ヘルメット・ヘッドランプ・覆面・軍手・靴底・アニメーション、`hanging_shade.glb` の巻き布・布切れ・アニメーションも自作。いずれも実在の人物をもとにしていない。`pale_figure.glb` を除く3体は、埋め込みのテクスチャを、画面に映る大きさに合わせて縮めてある（形状・骨・動きは元のまま）。

## 追加したいキャラクター

死亡演出で、いまはコードで作った仮モデルや、別の人物を作り替えた姿を使っているもの。どれも、既存の人物と同じ条件（glTF バイナリ・原点は足元・正面は +Z・実寸 m・骨の初期姿勢に回転なし・商用利用可）で用意する。

| 優先 | ファイル名（案） | キャラクター | 使う場面 | 必要な動き・表情 |
| :--- | :--- | :--- | :--- | :--- |
| 1 | `sign_worker.glb` | 重機の腕を振りかぶる作業員。紺の作業着・反射ベスト・軍手・ヘルメット・ヘッドランプ、覆面で顔は見えない、大柄な体 | ANM-42 の結末で、振り返ると立っている姿。ファイルは作成済みで、組み込みがまだ（いまは `turning_man.glb` に作業着とヘルメットを着せた仮の姿） | `Raise`（両手で持ち上げて静止する）・`Swing`（振り下ろす）。両手に握りの位置の骨 |
| 2 | `hanging_shade.glb` | 逆さの影。痩せた黒い体、青白い顔、床へ垂れる長い髪 | ANM-51 の映像と、天井を歩いて来る結末。ファイルは作成済みで、組み込みがまだ（いまはコードで作った仮の姿） | `Idle`（ぶら下がって揺れる）・`Walk`（天井を歩く）・`Stare`（顔を寄せる）、表情 `jawOpen` |
| 3 | `tv_crawler.glb` | 画面から這い出るもの。首と腕が異様に長い、異形化したキャスターの成れの果て（スーツの名残） | ANM-09 の、TV から影が溢れる結末 | `CrawlOut`（画面の縁を掴んで出る）・`Reach`（覆いかぶさる）、表情 `jawOpen` |
| 4 | `arsonist.glb` | 火を点けて立ち去る人物。フード姿で、顔は見えない | ANM-55 の結末。いまは音だけで表している。任意 | `Strike`（マッチを擦る）・`Walk` |
