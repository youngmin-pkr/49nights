import { z } from "zod";
import { FACE_NAMES } from "./parse.ts";

/** story/common.yaml과 story/<인물>-more.yaml의 형식 */

const Text = z.string().trim().min(1).refine((t) => !/[<>&]/.test(t), "글에 < > & 는 쓸 수 없어요");
const Picture = z.number().int().min(0).max(31);
const three = <T extends z.ZodType>(item: T) => z.array(item).length(3);

const SharedLine = z.strictObject({
  picture: Picture,
  /** 없으면 지문, 나는 주인공 */
  who: Text.optional(),
  text: Text,
  answers: three(z.strictObject({ text: Text, picture: Picture, who: Text, reply: Text })).optional(),
});
/** 메시지·통화는 화면의 줄 위치로 진행을 재기 때문에 1·2화의 구조는 고정이다. */
const episode = (length: number, choiceAt: number) =>
  z.array(SharedLine).length(length).refine((l) => l.every((z, i) => !!z.answers === (i === choiceAt)), `선택지는 ${choiceAt + 1}번째 줄에 하나만 있어야 해요`);

export const Common = z.strictObject({
  opening: z.array(z.array(Text).min(1).max(2)).length(8),
  episode1: episode(9, 7),
  episode2: episode(5, 4),
  choosePartner: Text,
  episode10: z.strictObject({
    opening: Text, rule: Text, notInLove: Text, question: Text, confess: Text, farewell: Text, reunion: Text, confessionFailed: Text,
  }),
  secondLifeOpening: Text,
  secondLifeQuestion: Text,
  daily: z.strictObject({ mornings: three(Text), question: Text, nights: three(Text) }),
});

const Talk = { text: Text, answers: three(z.strictObject({ text: Text, reply: Text })) };

export const More = z.strictObject({
  lastNight: z.strictObject({ fear: Text, confession: Text, companionAnswer: Text }),
  endings: z.strictObject({ companion: Text, farewell: Text }),
  secondLife: three(
    z.strictObject({
      title: Text,
      intro: Text,
      line: Text,
      answers: three(z.strictObject({ text: Text, face: z.enum(FACE_NAMES), reply: Text })),
      outro: Text,
    }),
  ),
  daily: z.strictObject({ first: Text, dates: three(z.strictObject({ place: Text, line: Text })) }),
  /** 순서가 곧 연락 번호. when은 읽는 사람을 위한 설명이다. */
  contacts: z.array(z.strictObject({ when: Text, ...Talk })).length(8),
  chats: z.array(z.strictObject(Talk)).length(2),
});

export type Common = z.infer<typeof Common>;
export type More = z.infer<typeof More>;
