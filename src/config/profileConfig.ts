import type { ProfileConfig } from "../types/config";

// 个人资料配置
export const profileConfig: ProfileConfig = {
	avatar: "assets/images/blogphoto.jpeg", // 相对于 /src 目录。如果以 '/' 开头，则相对于 /public 目录
	name: "普通人爱叨叨",
	bio: "所见 所思 所想 所信",
	typewriter: {
		enable: false, // 启用个人简介打字机效果
		speed: 80, // 打字速度（毫秒）
	},
	links: [
		{
			name: "X (Twitter)",
			icon: "fa7-brands:x-twitter",
			url: "https://x.com/birdy_man1",
		},
		{
			name: "GitHub",
			icon: "fa7-brands:github",
			url: "https://github.com/adair007",
		},
		{
			name: "Telegram",
			icon: "fa7-brands:telegram",
			url: "https://t.me/onemoresub",
		},
		{
			name: "Email",
			icon: "fa7-solid:envelope",
			url: "mailto:bird_man1@gmail.com",
		},

	],
};
