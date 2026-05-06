export type GroupType = "perfect" | "passive" | "separable";

export type GroupToken = {
  text: string;
  start: number;
  end: number;
  groupId: string | null;
};

export type GroupAnnotation = {
  id: string;
  type: GroupType;
  head: string;
  lemma: string;
  surface: string;
};

export type GroupRequest = {
  lang: "nl";
  text: string;
};

export type GroupResponse = {
  tokens: GroupToken[];
  groups: GroupAnnotation[];
};
