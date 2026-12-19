雾灯遗迹 · v3 游戏音频

所有声音为本项目原创合成，不含任何录音采样或外部素材。
tools/make_fog_audio.py 可重新生成。本地 MP3 提供常见浏览器解码支持；
不会自动播放，也不依赖第三方音源。音频阈值、混响、层次由游戏独立控制。

横扫在攻击生效的一刻触发，命中、未命中共用独立的空气声；确认命中时另叠加材质音。
轻扫、重扫分别有左右声道相反的两个版本，另有跳起、轻落地及重踏的独立音效。

V4: tools/make_fog_audio.py --v4-only creates separate release cues for heavy cleave, lunge, landing shock, charge, encounter alarm and encounter result. The extra flesh/stone layer is only triggered on contact.

V8：全部新增声音为合成，tools/make_fog_audio_v8.py 可重新生成。
护盾、穿雾箭、疗愈、冰霜、陷阱放置/爆发、突锋、潮汐分别有独立音色。
重斩与连段武技使用不同的风声和时长，命中后才追加材质撞击层。
NPC 对话、线索、石符操作/错误/成功、交易和三个新地貌另有本地音效。
首次点击开始后按默认舒适音量启用；可随时静音或调节。浏览器未收到用户交互前不会播放。
