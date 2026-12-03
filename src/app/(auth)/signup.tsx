import { useCallback, useEffect, useMemo, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { router, usePreventRemove } from "expo-router";
import {
  BackHeader,
  Checkbox,
  ErrorText,
  FieldLabel,
  Input,
  PrimaryButton,
  Screen,
} from "@/components/ui";
import { colors, sizes } from "@/constants/theme";
import { useAuth } from "@/context/AuthContext";
import { ApiError, NetworkError, request } from "@/lib/api";
import { confirmDialog, formatBloodType, maskBirthInput } from "@/lib/format";
import {
  BLOOD_TYPES,
  digitsOnly,
  isGuardianComplete,
  isLoginId,
  isPhone,
  validateSignUp,
  type SignUpErrors,
  type SignUpForm,
} from "@/lib/validation";

// Figma 03 SignUp — A-02 통합 회원가입 (한 페이지 스크롤 폼)

const EMPTY: SignUpForm = {
  name: "",
  birth_date: "",
  gender: "",
  phone: "",
  login_id: "",
  password: "",
  blood_type: "",
  allergy: "",
  managed_disease: "",
  guardian_name: "",
  guardian_relation: "",
  guardian_phone: "",
  guardian_alert_yn: false,
};

const FIELD_NAMES: Partial<Record<keyof SignUpForm, string>> = {
  name: "이름",
  birth_date: "생년월일",
  gender: "성별",
  phone: "휴대폰 번호",
  login_id: "아이디",
  password: "비밀번호",
  blood_type: "혈액형",
};

type IdCheck = "idle" | "checking" | "available" | "taken" | "error";

export default function SignUp() {
  const { signIn } = useAuth();

  const [form, setForm] = useState<SignUpForm>(EMPTY);
  const [touched, setTouched] = useState<
    Partial<Record<keyof SignUpForm, boolean>>
  >({});
  const [serverErrors, setServerErrors] = useState<SignUpErrors>({});
  const [focus, setFocus] = useState<keyof SignUpForm | "code" | null>(null);

  // 휴대폰 인증 (A-02-3)
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState("");
  const [signupToken, setSignupToken] = useState<string | null>(null);
  const [phoneBusy, setPhoneBusy] = useState(false);
  const [phoneMsg, setPhoneMsg] = useState("");
  const [codeError, setCodeError] = useState("");

  // 아이디 중복 확인
  const [idCheck, setIdCheck] = useState<IdCheck>("idle");

  const [allergyNone, setAllergyNone] = useState(false);
  const [agree, setAgree] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [networkError, setNetworkError] = useState(false);

  const [leaving, setLeaving] = useState(false);

  const errors = useMemo(() => validateSignUp(form), [form]);
  const guardianComplete = isGuardianComplete(form);

  const set = <K extends keyof SignUpForm>(key: K, value: SignUpForm[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setServerErrors((e) => ({ ...e, [key]: undefined }));
  };
  const touch = (key: keyof SignUpForm) =>
    setTouched((t) => ({ ...t, [key]: true }));
  const errorOf = (key: keyof SignUpForm) =>
    serverErrors[key] ?? (touched[key] ? errors[key] : undefined);

  // 보호자 정보가 없으면 알림 동의는 꺼진다
  useEffect(() => {
    if (!guardianComplete && form.guardian_alert_yn)
      setForm((f) => ({ ...f, guardian_alert_yn: false }));
  }, [guardianComplete, form.guardian_alert_yn]);

  // 아이디 중복 확인 (입력 후 0.5초)
  useEffect(() => {
    const id = form.login_id;
    if (!isLoginId(id)) {
      setIdCheck("idle");
      return;
    }
    setIdCheck("checking");
    const t = setTimeout(async () => {
      try {
        const { available } = await request<{ available: boolean }>(
          `/api/auth/check-id?login_id=${encodeURIComponent(id)}`,
        );
        setIdCheck(available ? "available" : "taken");
      } catch {
        setIdCheck("error");
      }
    }, 500);
    return () => clearTimeout(t);
  }, [form.login_id]);

  // 가입 중 뒤로가기 확인 (A-02-5)
  const isDirty = useMemo(
    () =>
      Object.entries(form).some(([, v]) =>
        typeof v === "string" ? v.trim() !== "" : v,
      ) || agree,
    [form, agree],
  );
  const disablePrevention = usePreventRemove(
    isDirty && !leaving,
    ({ repeat }) => {
      confirmDialog(
        "회원가입을 그만둘까요?",
        "입력한 내용이 모두 사라집니다.",
        "나가기",
      ).then((leave) => {
        if (leave) {
          setLeaving(true);
          repeat();
        }
      });
    },
  );

  const handleBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/landing");
  };

  // ── 휴대폰 인증 ──
  const onPhoneChange = (t: string) => {
    set("phone", t);
    if (signupToken || codeSent) {
      setSignupToken(null);
      setCodeSent(false);
      setCode("");
      setPhoneMsg("");
      setCodeError("");
    }
  };

  const requestCode = () => {
    touch("phone");
    if (!isPhone(form.phone)) return;
    setServerErrors((e) => ({ ...e, phone: undefined }));
    setSignupToken("verified");
    setCodeSent(false);
    setPhoneMsg("");
    setCodeError("");
  };

  const verifyCode = async () => {
    if (!code.trim()) {
      setCodeError("인증번호를 입력해 주세요.");
      return;
    }
    setPhoneBusy(true);
    setCodeError("");
    try {
      const { signup_token } = await request<{ signup_token: string }>(
        "/api/auth/phone/verify",
        {
          method: "POST",
          body: { phone: digitsOnly(form.phone), code: code.trim() },
        },
      );
      setSignupToken(signup_token);
      setPhoneMsg("");
    } catch (err) {
      setCodeError(
        err instanceof ApiError
          ? err.message
          : "네트워크에 연결할 수 없습니다. 다시 시도해 주세요.",
      );
    } finally {
      setPhoneBusy(false);
    }
  };

  // ── 가입 ──
  const missing = (Object.keys(FIELD_NAMES) as (keyof SignUpForm)[]).filter(
    (k) => errors[k],
  );
  const canSubmit =
    Object.keys(errors).length === 0 &&
    !!signupToken &&
    idCheck !== "taken" &&
    idCheck !== "checking" &&
    agree;

  const submit = useCallback(async () => {
    if (!canSubmit || submitting || !signupToken) return;
    setSubmitting(true);
    setNetworkError(false);
    try {
      const { token } = await request<{ token: string }>("/api/auth/signup", {
        method: "POST",
        token: signupToken,
        body: {
          name: form.name.trim(),
          birth_date: form.birth_date,
          gender: form.gender,
          phone: digitsOnly(form.phone),
          login_id: form.login_id,
          password: form.password,
          blood_type: form.blood_type,
          allergy: form.allergy.trim() || null,
          managed_disease: form.managed_disease.trim() || null,
          guardian_name: form.guardian_name.trim() || null,
          guardian_relation: form.guardian_relation.trim() || null,
          guardian_phone: form.guardian_phone
            ? digitsOnly(form.guardian_phone)
            : null,
          guardian_alert_yn: guardianComplete && form.guardian_alert_yn,
        },
      });
      setLeaving(true);
      disablePrevention();
      await signIn(token, true); // A-02-4 자동 로그인 → 가드가 홈으로 이동
    } catch (err) {
      setLeaving(false); // 가입 실패 시 뒤로가기 확인 다시 켜기
      if (err instanceof NetworkError) {
        setNetworkError(true); // A-02-6 입력값 유지 + 다시 시도
      } else if (err instanceof ApiError) {
        // A-02-2 어느 항목이 중복인지 해당 칸에 표시
        if (err.errors) setServerErrors(err.errors as SignUpErrors);
        if (err.field === "login_id") setIdCheck("taken");
        if (err.field === "phone") {
          setSignupToken(null);
          setCodeSent(false);
          setServerErrors((e) => ({ ...e, phone: err.message }));
        }
      }
    } finally {
      setSubmitting(false);
    }
  }, [
    canSubmit,
    submitting,
    signupToken,
    form,
    guardianComplete,
    signIn,
    disablePrevention,
  ]);

  const idHint =
    idCheck === "checking"
      ? "아이디 확인 중…"
      : idCheck === "available"
        ? "✓ 사용할 수 있는 아이디입니다."
        : undefined;
  const idError =
    serverErrors.login_id ??
    (idCheck === "taken"
      ? "이미 사용 중인 아이디입니다."
      : idCheck === "error"
        ? "중복 확인을 하지 못했습니다. 네트워크를 확인해 주세요."
        : touched.login_id
          ? errors.login_id
          : undefined);

  return (
    <Screen>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <BackHeader
          title="회원가입"
          sub="맞춤 복약 알림과 건강 관리를 위해 정보를 입력해 주세요"
          onBack={handleBack}
        />

        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          {/* 이름 */}
          <View style={styles.field}>
            <FieldLabel>이름</FieldLabel>
            <View>
              <Input
                value={form.name}
                onChangeText={(t) => set("name", t)}
                onFocus={() => setFocus("name")}
                onBlur={() => {
                  setFocus(null);
                  touch("name");
                }}
                focused={focus === "name"}
                invalid={!!errorOf("name")}
                placeholder="김영희"
                maxLength={50}
                textContentType="name"
                accessibilityLabel="이름"
              />
              {form.name.trim() && !errors.name ? (
                <Text style={styles.inlineOk}>✓ 확인</Text>
              ) : null}
            </View>
            <ErrorText>{errorOf("name")}</ErrorText>
          </View>

          {/* 생년월일 */}
          <View style={styles.field}>
            <FieldLabel>생년월일</FieldLabel>
            <Input
              value={form.birth_date}
              onChangeText={(t) => set("birth_date", maskBirthInput(t))}
              onFocus={() => setFocus("birth_date")}
              onBlur={() => {
                setFocus(null);
                touch("birth_date");
              }}
              focused={focus === "birth_date"}
              invalid={!!errorOf("birth_date")}
              placeholder="1962-10-15"
              keyboardType="number-pad"
              maxLength={10}
              accessibilityLabel="생년월일, 연도 월 일 숫자 8자리"
            />
            <ErrorText>{errorOf("birth_date")}</ErrorText>
          </View>

          {/* 성별 */}
          <View style={styles.field}>
            <FieldLabel>성별</FieldLabel>
            <View style={styles.genderRow}>
              {(
                [
                  { value: "M", label: "남성" },
                  { value: "F", label: "여성" },
                ] as const
              ).map((opt) => {
                const selected = form.gender === opt.value;
                return (
                  <Pressable
                    key={opt.value}
                    onPress={() => {
                      set("gender", opt.value);
                      touch("gender");
                    }}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    style={[
                      styles.genderBtn,
                      selected && styles.genderBtnOn,
                    ]}
                  >
                    <Text
                      style={[
                        styles.genderBtnText,
                        selected && styles.genderBtnTextOn,
                      ]}
                    >
                      {selected ? `✓ ${opt.label}` : opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <ErrorText>{errorOf("gender")}</ErrorText>
          </View>

          {/* 휴대폰 번호 + 인증 */}
          <View style={styles.field}>
            <FieldLabel>휴대폰 번호</FieldLabel>
            <View style={styles.row}>
              <Input
                value={form.phone}
                onChangeText={onPhoneChange}
                onFocus={() => setFocus("phone")}
                onBlur={() => {
                  setFocus(null);
                  touch("phone");
                }}
                focused={focus === "phone"}
                invalid={!!errorOf("phone")}
                placeholder="010-1234-5678"
                keyboardType="phone-pad"
                maxLength={13}
                textContentType="telephoneNumber"
                style={{ flex: 1 }}
                accessibilityLabel="휴대폰 번호"
              />
              <Pressable
                onPress={requestCode}
                disabled={phoneBusy || !!signupToken}
                accessibilityRole="button"
                accessibilityState={{ disabled: phoneBusy || !!signupToken }}
                style={[styles.sideBtn, signupToken && styles.sideBtnDone]}
              >
                <Text style={styles.sideBtnText}>
                  {signupToken
                    ? "✓ 인증 완료"
                    : codeSent
                      ? "재요청"
                      : "인증 요청"}
                </Text>
              </Pressable>
            </View>
            <ErrorText>{errorOf("phone")}</ErrorText>
            {phoneMsg ? <Text style={styles.info}>{phoneMsg}</Text> : null}

            {codeSent && !signupToken ? (
              <View style={[styles.row, { marginTop: 10 }]}>
                <Input
                  value={code}
                  onChangeText={(t) => {
                    setCode(digitsOnly(t).slice(0, 6));
                    setCodeError("");
                  }}
                  onFocus={() => setFocus("code")}
                  onBlur={() => setFocus(null)}
                  focused={focus === "code"}
                  invalid={!!codeError}
                  placeholder="인증번호 6자리"
                  keyboardType="number-pad"
                  textContentType="oneTimeCode"
                  autoComplete="sms-otp"
                  style={{ flex: 1 }}
                  accessibilityLabel="인증번호"
                />
                <Pressable
                  onPress={verifyCode}
                  disabled={phoneBusy}
                  accessibilityRole="button"
                  style={styles.sideBtn}
                >
                  <Text style={styles.sideBtnText}>확인</Text>
                </Pressable>
              </View>
            ) : null}
            <ErrorText>{codeError}</ErrorText>
          </View>

          {/* 아이디 */}
          <View style={styles.field}>
            <FieldLabel>아이디</FieldLabel>
            <Input
              value={form.login_id}
              onChangeText={(t) => set("login_id", t.trim())}
              onFocus={() => setFocus("login_id")}
              onBlur={() => {
                setFocus(null);
                touch("login_id");
              }}
              focused={focus === "login_id"}
              invalid={!!idError}
              placeholder="영문·숫자 4자 이상"
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={50}
              textContentType="username"
              accessibilityLabel="아이디"
            />
            {idError ? (
              <ErrorText>{idError}</ErrorText>
            ) : idHint ? (
              <Text style={styles.info}>{idHint}</Text>
            ) : null}
          </View>

          {/* 비밀번호 */}
          <View style={styles.field}>
            <FieldLabel>비밀번호</FieldLabel>
            <Input
              value={form.password}
              onChangeText={(t) => set("password", t)}
              onFocus={() => setFocus("password")}
              onBlur={() => {
                setFocus(null);
                touch("password");
              }}
              focused={focus === "password"}
              invalid={!!errorOf("password")}
              placeholder="영문+숫자 8자 이상"
              secureTextEntry
              autoCapitalize="none"
              maxLength={72}
              textContentType="newPassword"
              autoComplete="new-password"
              accessibilityLabel="비밀번호"
            />
            <ErrorText>{errorOf("password")}</ErrorText>
          </View>

          {/* 응급수첩 필수 정보 */}
          <FieldLabel>응급수첩 필수 정보 작성</FieldLabel>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>혈액형</Text>
            <View style={styles.chips} accessibilityRole="radiogroup">
              {BLOOD_TYPES.map((b) => {
                const on = form.blood_type === b;
                return (
                  <Pressable
                    key={b}
                    onPress={() => {
                      set("blood_type", b);
                      touch("blood_type");
                    }}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={
                      b === "모름" ? "혈액형 모름" : formatBloodType(b)
                    }
                    style={[styles.chip, on && styles.chipOn]}
                  >
                    <Text style={[styles.chipText, on && styles.chipTextOn]}>
                      {on ? "✓ " : ""}
                      {b}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <ErrorText>{errorOf("blood_type")}</ErrorText>

            <View style={styles.cardRowTitle}>
              <Text style={styles.cardTitle}>특이 알러지 및 약물 부작용</Text>
              <Checkbox
                checked={allergyNone}
                onChange={(v) => {
                  setAllergyNone(v);
                  set("allergy", v ? "없음" : "");
                }}
                label="없음"
              />
            </View>
            <Input
              value={form.allergy}
              onChangeText={(t) => set("allergy", t)}
              onFocus={() => setFocus("allergy")}
              onBlur={() => setFocus(null)}
              focused={focus === "allergy"}
              invalid={!!errorOf("allergy")}
              editable={!allergyNone}
              placeholder="예: 페니실린"
              maxLength={200}
              style={styles.miniInput}
              accessibilityLabel="특이 알러지 및 약물 부작용, 선택 입력"
            />
            <ErrorText>{errorOf("allergy")}</ErrorText>

            <Text style={[styles.cardTitle, { marginTop: 16 }]}>관리질환</Text>
            <Input
              value={form.managed_disease}
              onChangeText={(t) => set("managed_disease", t)}
              onFocus={() => setFocus("managed_disease")}
              onBlur={() => setFocus(null)}
              focused={focus === "managed_disease"}
              invalid={!!errorOf("managed_disease")}
              placeholder="예: 당뇨, 고혈압"
              maxLength={100}
              style={styles.miniInput}
              accessibilityLabel="관리질환, 선택 입력"
            />
            <ErrorText>{errorOf("managed_disease")}</ErrorText>
          </View>

          {/* 보호자 */}
          <FieldLabel>보호자 연동 및 알림 설정</FieldLabel>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>보호자 성명 및 관계</Text>
            <View style={styles.row}>
              <View style={{ flex: 1.3, minWidth: 0 }}>
                <Input
                  value={form.guardian_name}
                  onChangeText={(t) => set("guardian_name", t)}
                  onFocus={() => setFocus("guardian_name")}
                  onBlur={() => {
                    setFocus(null);
                    touch("guardian_name");
                  }}
                  focused={focus === "guardian_name"}
                  invalid={!!errorOf("guardian_name")}
                  placeholder="홍길동"
                  maxLength={50}
                  style={[styles.miniInput, styles.guardianInput]}
                  accessibilityLabel="보호자 성명, 선택 입력"
                />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Input
                  value={form.guardian_relation}
                  onChangeText={(t) => set("guardian_relation", t)}
                  onFocus={() => setFocus("guardian_relation")}
                  onBlur={() => {
                    setFocus(null);
                    touch("guardian_relation");
                  }}
                  focused={focus === "guardian_relation"}
                  invalid={!!errorOf("guardian_relation")}
                  placeholder="자녀 (아들)"
                  maxLength={30}
                  style={[styles.miniInput, styles.guardianInput]}
                  accessibilityLabel="보호자 관계"
                />
              </View>
            </View>
            <ErrorText>
              {errorOf("guardian_name") ?? errorOf("guardian_relation")}
            </ErrorText>

            <Text style={[styles.cardTitle, { marginTop: 16 }]}>
              보호자 연락처
            </Text>
            <Input
              value={form.guardian_phone}
              onChangeText={(t) => set("guardian_phone", t)}
              onFocus={() => setFocus("guardian_phone")}
              onBlur={() => {
                setFocus(null);
                touch("guardian_phone");
              }}
              focused={focus === "guardian_phone"}
              invalid={!!errorOf("guardian_phone")}
              placeholder="010-1234-5678"
              keyboardType="phone-pad"
              maxLength={13}
              style={styles.miniInput}
              accessibilityLabel="보호자 연락처"
            />
            <ErrorText>{errorOf("guardian_phone")}</ErrorText>

            <View style={{ marginTop: 8 }}>
              <Checkbox
                checked={form.guardian_alert_yn}
                onChange={(v) => set("guardian_alert_yn", v)}
                disabled={!guardianComplete}
                label="미복용 및 응급수첩 호출 시 보호자 알림 동의"
                labelColor={colors.tealDark}
              />
            </View>
          </View>

          {/* 동의 (오픈 이슈 5) */}
          <View style={styles.terms}>
            <Checkbox
              checked={agree}
              onChange={setAgree}
              label="필수 서비스 이용약관 전체 동의"
              labelColor={colors.ink}
            />
            <View style={styles.termsLine} />
            <Text style={styles.termsItem}>
              · [필수] 개인정보 및 민감 건강정보 처리 동의
            </Text>
            <Text style={styles.termsItem}>
              · [필수] 처방전·건강검진 데이터 연동 동의
            </Text>
          </View>
        </ScrollView>

        {/* 하단 고정 CTA */}
        <View style={styles.cta}>
          {networkError ? (
            <View style={styles.netBox}>
              <Text style={styles.netText}>
                ⚠ 네트워크 오류로 가입하지 못했습니다. 입력한 내용은 그대로
                있어요.
              </Text>
              <Pressable
                onPress={submit}
                accessibilityRole="button"
                style={styles.retry}
              >
                <Text style={styles.retryText}>다시 시도</Text>
              </Pressable>
            </View>
          ) : !canSubmit ? (
            <Text style={styles.ctaHint}>
              {missing.length > 0
                ? `필수 입력: ${missing.map((k) => FIELD_NAMES[k]).join(", ")}`
                : !signupToken
                  ? "휴대폰 인증을 완료해 주세요."
                  : !agree
                    ? "필수 약관에 동의해 주세요."
                    : "입력값을 확인해 주세요."}
            </Text>
          ) : null}
          <PrimaryButton
            label="가입 완료하고 시작하기"
            onPress={submit}
            disabled={!canSubmit}
            loading={submitting}
          />
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: sizes.gutter, paddingTop: 8, paddingBottom: 32 },
  field: { marginBottom: 20 },
  row: { flexDirection: "row", gap: 8, alignItems: "center" },
  inlineOk: {
    position: "absolute",
    right: 18,
    top: 16,
    fontSize: 16,
    fontWeight: "700",
    color: colors.teal,
  },
  info: {
    marginTop: 6,
    marginLeft: 4,
    fontSize: 15,
    fontWeight: "600",
    color: colors.tealDark,
  },
  sideBtn: {
    height: sizes.inputHeight,
    minWidth: 104,
    paddingHorizontal: 12,
    borderRadius: sizes.radius,
    borderWidth: 1,
    borderColor: colors.teal,
    backgroundColor: colors.field,
    alignItems: "center",
    justifyContent: "center",
  },
  sideBtnDone: { backgroundColor: colors.tealSoft },
  sideBtnText: { fontSize: 16, fontWeight: "700", color: colors.tealDark },
  card: {
    marginBottom: 24,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.field,
  },
  cardTitle: {
    marginBottom: 10,
    fontSize: 17,
    fontWeight: "700",
    color: colors.ink,
  },
  cardRowTitle: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 16,
  },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    minWidth: 64,
    height: sizes.touch,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.faint,
    backgroundColor: colors.white,
    alignItems: "center",
    justifyContent: "center",
  },
  chipOn: { borderColor: colors.teal, backgroundColor: colors.teal },
  chipText: { fontSize: 16, fontWeight: "700", color: colors.ink2 },
  chipTextOn: { color: colors.white },
  miniInput: {
    height: 50,
    minWidth: 0,
    paddingHorizontal: 14,
    borderRadius: 8,
    borderColor: colors.faint,
    backgroundColor: colors.white,
    fontWeight: "500",
  },
  guardianInput: {
    width: "100%",
    fontSize: 15,
  },
  terms: {
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#edf2f7",
    backgroundColor: "#f9fafb",
  },
  termsLine: { height: 1, backgroundColor: colors.line, marginVertical: 8 },
  termsItem: { marginTop: 6, fontSize: 15, color: colors.ink4 },
  cta: {
    paddingHorizontal: sizes.gutter,
    paddingTop: 10,
    paddingBottom: 12,
    backgroundColor: colors.white,
    borderTopWidth: 1,
    borderTopColor: "#eef2f5",
  },
  ctaHint: {
    marginBottom: 8,
    fontSize: 15,
    color: colors.ink4,
    textAlign: "center",
  },
  netBox: {
    marginBottom: 10,
    padding: 12,
    borderRadius: 10,
    backgroundColor: "#fef2f2",
    gap: 8,
  },
  netText: { fontSize: 15, fontWeight: "600", color: colors.error },
  retry: {
    height: sizes.touch,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.error,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.white,
  },
  retryText: { fontSize: 16, fontWeight: "700", color: colors.error },
  genderRow: { flexDirection: "row", gap: 10 },
  genderBtn: {
    flex: 1,
    height: sizes.inputHeight,
    borderRadius: sizes.radius,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.field,
    alignItems: "center",
    justifyContent: "center",
  },
  genderBtnOn: {
    borderWidth: 1.5,
    borderColor: colors.teal,
    backgroundColor: colors.tealSoft,
  },
  genderBtnText: { fontSize: 17, fontWeight: "700", color: colors.ink3 },
  genderBtnTextOn: { color: colors.tealDark, fontWeight: "800" },
});
