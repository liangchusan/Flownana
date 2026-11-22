import type { Locale } from "./locales.ts";

const labels = {
  en: ["AI Image & Video Generation", "AI Image Generator", "AI Image to Video Generator", "Create images and videos from prompts and reference media.", "Upload a photo or illustration and describe the motion to create a short video."],
  ja: ["AI画像・動画生成", "AI画像生成", "画像から動画を作るAI", "テキストや参考素材から画像や動画を作成できます。", "写真やイラストをアップロードし、動きを指定して短い動画を作成できます。"],
  ko: ["AI 이미지·동영상 생성", "AI 이미지 생성기", "AI 이미지 동영상 변환", "텍스트와 참고 자료로 이미지와 동영상을 만들어 보세요.", "사진이나 그림을 올리고 원하는 움직임을 입력해 짧은 동영상을 만들어 보세요."],
  "zh-TW": ["AI 圖片與影片生成", "AI 圖片生成器", "AI 圖片轉影片", "輸入文字或上傳參考素材，生成圖片與影片。", "上傳照片或插畫，描述想要的動作，即可生成短片。"],
} satisfies Record<Locale, readonly string[]>;

export function workspacePageCopy(path: string, locale: Locale) {
  if (path !== "/" && path !== "/image" && path !== "/video") return null;
  const [home, image, video, intro, videoIntro] = labels[locale];
  return {
    title: `${path === "/" ? home : path === "/video" ? video : image} | Flownana`,
    description: path === "/video" ? videoIntro : intro,
  };
}
