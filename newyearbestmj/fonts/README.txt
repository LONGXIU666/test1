本目录中的字体为霞鹜文楷（LXGW WenKai 1.7.0）的本地网页字体子集。
来源：https://www.npmjs.com/package/lxgw-wenkai-webfont
授权：SIL Open Font License 1.1，详见 OFL.txt。

lxgw-wenkai.css 只声明两个字体文件：
  - NewYearKai-Regular.woff2（常规 400，约 192KB）
  - NewYearKai-Bold.woff2（加粗 700，约 190KB）
由页面脚本统计实际用到的 927 个汉字 / 标点后合并生成（含祝福语中的“美娟”二字），
并过滤掉 emoji 区间，保证 emoji 继续使用手机或电脑自带的彩色 emoji 字体。
电脑端与手机端加载完全相同的 woff2 文件，因此中文显示一致，微信里也只需 2 次字体请求。
如果后续修改了页面文案并新增了生僻字，需要重新生成这两个字体子集，否则新字会回退到系统楷体显示。
