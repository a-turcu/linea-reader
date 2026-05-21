export type GroupType = "perfect" | "passive" | "separable" | "reflexive" | "modal";

export type GroupToken = {
  text: string;
  start: number;
  end: number;
  groupId: string | null;
  pos?: string;
  lemma?: string;
  verb_form?: string;
  tense?: string;
};

export type GroupAnnotation = {
  id: string;
  type: GroupType;
  head: string;
  lemma: string;
  surface: string;
  tense?: string;
  modal?: string;
  reflexive?: boolean;
};

export type GroupRequest = {
  lang: "nl";
  text: string;
};

export type GroupResponse = {
  tokens: GroupToken[];
  groups: GroupAnnotation[];
};

export type GroupBatchResponse = {
  results: (GroupResponse | null)[];
};
