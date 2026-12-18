雾灯遗迹 · v3 游戏音频

所有声音为本项目原创合成，不含任何录音采样或外部素材。
tools/make_fog_audio.py 可重新生成。本地 MP3 提供常见浏览器解码支持；
不会自动播放，也不依赖第三方音源。音频阈值、混响、层次由游戏独立控制。

横扫在攻击生效的一刻触发，命中、未命中共用独立的空气声；确认命中时另叠加材质音。
轻扫、重扫分别有左右声道相反的两个版本，另有跳起、轻落地及重踏的独立音效。

V4: tools/make_fog_audio.py --v4-only creates separate release cues for heavy cleave, lunge, landing shock, charge, encounter alarm and encounter result. The extra flesh/stone layer is only triggered on contact.
