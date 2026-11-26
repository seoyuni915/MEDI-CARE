import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { ErrorText, PrimaryButton } from '@/components/ui';
import { colors, sizes } from '@/constants/theme';
import { ApiError } from '@/lib/api';
import { maskDocument, scanDocument } from './api';
import { PrivacyNote } from './components';
import { DOC_TYPE_LABEL } from './constants';
import type { AttachedDoc, DocType, OcrResult } from './types';

// 서류 추가 흐름 (C-01-3 ~ C-01-5, PRD #29·#30)
//  1) 서류 종류 고르기 → 2) 카메라 촬영 또는 앨범 선택 → 3) 서버가 자동 마스킹 + 인식
//  4-a) 성공: 가려진 이미지를 확인하고 추가
//  4-b) 자동 마스킹 실패: 직접 가리기(드래그로 검은 박스) 또는 다시 찍기

type Step = 'type' | 'source' | 'busy' | 'preview' | 'mask';

interface Picked {
  base64: string;
  uri: string;
  width: number;
  height: number;
}

export interface CaptureResult {
  doc: AttachedDoc;
  ocr: OcrResult | null; // null이면 인식 실패
}

export default function DocumentCapture({
  visible,
  types,
  onClose,
  onAdded,
}: {
  visible: boolean;
  types: DocType[];
  onClose: () => void;
  onAdded: (result: CaptureResult) => void;
}) {
  const [step, setStep] = useState<Step>('type');
  const [type, setType] = useState<DocType>(types[0]);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [result, setResult] = useState<CaptureResult | null>(null);
  const [boxes, setBoxes] = useState<number[][]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!visible) return;
    setStep(types.length > 1 ? 'type' : 'source');
    setType(types[0]);
    setPicked(null);
    setResult(null);
    setBoxes([]);
    setError('');
  }, [visible, types]);

  const pick = async (source: 'camera' | 'library') => {
    setError('');
    try {
      if (source === 'camera' && Platform.OS !== 'web') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          setError('카메라 권한이 필요해요. 설정에서 허용해 주세요.');
          return;
        }
      }
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], base64: true, quality: 0.6 };
      const res =
        source === 'camera'
          ? await ImagePicker.launchCameraAsync(options)
          : await ImagePicker.launchImageLibraryAsync(options);
      if (res.canceled || !res.assets?.[0]) return;
      const a = res.assets[0];
      const base64 = a.base64 ?? a.uri.replace(/^data:image\/\w+;base64,/, '');
      if (!base64) {
        setError('사진을 불러오지 못했어요. 다시 시도해 주세요.');
        return;
      }
      const p: Picked = { base64, uri: `data:image/jpeg;base64,${base64}`, width: a.width, height: a.height };
      setPicked(p);
      await scan(p);
    } catch {
      setError('사진을 불러오지 못했어요. 다시 시도해 주세요.');
    }
  };

  const scan = async (p: Picked) => {
    setStep('busy');
    try {
      const res = await scanDocument(type, p.base64);
      if (res.masked && res.document && res.preview_base64) {
        const ocr = res.ocr ?? null;
        const recognized = !!ocr && (ocr.facility_name || ocr.claim_amount || ocr.claim_detail);
        setResult({
          doc: { ...res.document, preview: `data:image/jpeg;base64,${res.preview_base64}` },
          ocr: recognized ? ocr : null,
        });
        setStep('preview');
      } else {
        // 자동 마스킹 실패 → 직접 가리기 (인식도 실패한 것)
        setBoxes([]);
        setStep('mask');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '서류를 확인하지 못했어요. 다시 시도해 주세요.');
      setStep('source');
    }
  };

  const submitMask = async () => {
    if (!picked || boxes.length === 0) return;
    setStep('busy');
    try {
      const res = await maskDocument(type, picked.base64, boxes);
      if (!res.document || !res.preview_base64) throw new Error('mask');
      setResult({ doc: { ...res.document, preview: `data:image/jpeg;base64,${res.preview_base64}` }, ocr: null });
      setStep('preview');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '가리기를 저장하지 못했어요. 다시 시도해 주세요.');
      setStep('mask');
    }
  };

  const retake = () => {
    setPicked(null);
    setResult(null);
    setBoxes([]);
    setError('');
    setStep('source');
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={s.backdrop}>
        <View style={s.sheet}>
          <View style={s.sheetHead}>
            <Text style={s.sheetTitle}>
              {step === 'type' ? '어떤 서류인가요?' : step === 'mask' ? '민감정보 가리기' : DOC_TYPE_LABEL[type]}
            </Text>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="닫기" hitSlop={8} style={s.close}>
              <Text style={s.closeText}>닫기</Text>
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={{ paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
            {step === 'type'
              ? types.map((t) => (
                  <Pressable
                    key={t}
                    onPress={() => {
                      setType(t);
                      setStep('source');
                    }}
                    accessibilityRole="button"
                    style={({ pressed }) => [s.option, pressed && { opacity: 0.85 }]}
                  >
                    <Text style={s.optionText}>{DOC_TYPE_LABEL[t]}</Text>
                  </Pressable>
                ))
              : null}

            {step === 'source' ? (
              <>
                <Pressable onPress={() => pick('camera')} accessibilityRole="button" style={s.option}>
                  <Text style={s.optionText}>카메라로 촬영하기</Text>
                </Pressable>
                <Pressable onPress={() => pick('library')} accessibilityRole="button" style={s.option}>
                  <Text style={s.optionText}>앨범에서 선택하기</Text>
                </Pressable>
                <ErrorText>{error}</ErrorText>
                <PrivacyNote />
              </>
            ) : null}

            {step === 'busy' ? (
              <View style={s.busy}>
                <ActivityIndicator color={colors.teal} size="large" />
                <Text style={s.busyText}>민감정보를 가리고 글자를 읽는 중이에요…</Text>
              </View>
            ) : null}

            {step === 'preview' && result ? (
              <>
                <Text style={s.guide}>주민등록번호 등 민감정보가 가려졌는지 확인해 주세요.</Text>
                <Image source={{ uri: result.doc.preview }} style={s.previewImage} resizeMode="contain" />
                <PrimaryButton
                  label="이 서류 추가하기"
                  onPress={() => {
                    onAdded(result);
                    onClose();
                  }}
                  style={{ marginTop: 16 }}
                />
                <Pressable onPress={retake} accessibilityRole="button" style={s.link}>
                  <Text style={s.linkText}>다시 찍기</Text>
                </Pressable>
                <PrivacyNote />
              </>
            ) : null}

            {step === 'mask' && picked ? (
              <>
                <Text style={s.guide}>
                  자동으로 가리지 못했어요. 주민등록번호 뒷자리 등 가릴 부분을 손가락으로 끌어서 검은 박스로 덮어
                  주세요.
                </Text>
                <MaskTool picked={picked} boxes={boxes} onChange={setBoxes} />
                <View style={s.maskActions}>
                  <Pressable
                    onPress={() => setBoxes((b) => b.slice(0, -1))}
                    disabled={boxes.length === 0}
                    accessibilityRole="button"
                    style={[s.smallBtn, boxes.length === 0 && { opacity: 0.4 }]}
                  >
                    <Text style={s.smallBtnText}>되돌리기</Text>
                  </Pressable>
                  <Pressable onPress={retake} accessibilityRole="button" style={s.smallBtn}>
                    <Text style={s.smallBtnText}>다시 찍기</Text>
                  </Pressable>
                </View>
                <ErrorText>{error}</ErrorText>
                <PrimaryButton
                  label="가리기 완료"
                  onPress={submitMask}
                  disabled={boxes.length === 0}
                  style={{ marginTop: 12 }}
                />
                <PrivacyNote />
              </>
            ) : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

// 사진 위에 드래그로 검은 박스를 그린다. 좌표는 [ymin, xmin, ymax, xmax] 0~1000으로 저장.
function MaskTool({
  picked,
  boxes,
  onChange,
}: {
  picked: Picked;
  boxes: number[][];
  onChange: (b: number[][]) => void;
}) {
  const [size, setSize] = useState({ w: picked.width, h: picked.height });
  const [frameW, setFrameW] = useState(0);
  const [drag, setDrag] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);

  useEffect(() => {
    if (picked.width > 0 && picked.height > 0) return;
    Image.getSize(picked.uri, (w, h) => setSize({ w, h }), () => setSize({ w: 3, h: 4 }));
  }, [picked]);

  const frameH = size.w > 0 ? (frameW * size.h) / size.w : frameW;
  const clampX = (v: number) => Math.max(0, Math.min(frameW, v));
  const clampY = (v: number) => Math.max(0, Math.min(frameH, v));

  const start = (e: GestureResponderEvent) => {
    const { locationX, locationY } = e.nativeEvent;
    setDrag({ x0: clampX(locationX), y0: clampY(locationY), x1: clampX(locationX), y1: clampY(locationY) });
  };
  const move = (e: GestureResponderEvent) => {
    const { locationX, locationY } = e.nativeEvent;
    setDrag((d) => (d ? { ...d, x1: clampX(locationX), y1: clampY(locationY) } : d));
  };
  const end = () => {
    if (drag && frameW > 0 && frameH > 0) {
      const xmin = Math.min(drag.x0, drag.x1);
      const xmax = Math.max(drag.x0, drag.x1);
      const ymin = Math.min(drag.y0, drag.y1);
      const ymax = Math.max(drag.y0, drag.y1);
      if (xmax - xmin > 6 && ymax - ymin > 6) {
        onChange([
          ...boxes,
          [
            Math.round((ymin / frameH) * 1000),
            Math.round((xmin / frameW) * 1000),
            Math.round((ymax / frameH) * 1000),
            Math.round((xmax / frameW) * 1000),
          ],
        ]);
      }
    }
    setDrag(null);
  };

  const toStyle = ([ymin, xmin, ymax, xmax]: number[]) => ({
    left: (xmin / 1000) * frameW,
    top: (ymin / 1000) * frameH,
    width: ((xmax - xmin) / 1000) * frameW,
    height: ((ymax - ymin) / 1000) * frameH,
  });

  return (
    <View
      onLayout={(e: LayoutChangeEvent) => setFrameW(e.nativeEvent.layout.width)}
      style={[s.maskFrame, { height: frameH || 300 }]}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderGrant={start}
      onResponderMove={move}
      onResponderRelease={end}
      onResponderTerminate={end}
      accessibilityLabel="가릴 부분을 끌어서 검은 박스를 그리는 영역"
    >
      <Image source={{ uri: picked.uri }} style={StyleSheet.absoluteFill} resizeMode="stretch" pointerEvents="none" />
      {boxes.map((b, i) => (
        <View key={i} pointerEvents="none" style={[s.box, toStyle(b)]} />
      ))}
      {drag ? (
        <View
          pointerEvents="none"
          style={[
            s.box,
            s.boxDraft,
            {
              left: Math.min(drag.x0, drag.x1),
              top: Math.min(drag.y0, drag.y1),
              width: Math.abs(drag.x1 - drag.x0),
              height: Math.abs(drag.y1 - drag.y0),
            },
          ]}
        />
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', justifyContent: 'flex-end', alignItems: 'center' },
  sheet: {
    width: '100%',
    maxWidth: sizes.frameWidth,
    maxHeight: '92%',
    paddingHorizontal: sizes.gutter,
    paddingTop: 20,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    backgroundColor: colors.white,
  },
  sheetHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  sheetTitle: { fontSize: 20, fontWeight: '700', color: colors.ink, flex: 1 },
  close: { minHeight: 44, minWidth: 48, alignItems: 'flex-end', justifyContent: 'center' },
  closeText: { fontSize: 16, fontWeight: '700', color: colors.ink4 },
  option: {
    minHeight: 60,
    marginBottom: 12,
    paddingHorizontal: 20,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#d6ece8',
    backgroundColor: colors.tealSoft,
    justifyContent: 'center',
  },
  optionText: { fontSize: 18, fontWeight: '700', color: colors.tealDark },
  busy: { alignItems: 'center', paddingVertical: 48, gap: 16 },
  busyText: { fontSize: 16, color: colors.ink3 },
  guide: { marginBottom: 12, fontSize: 16, lineHeight: 22, color: colors.ink2 },
  previewImage: { width: '100%', height: 360, borderRadius: 12, backgroundColor: colors.field },
  link: { marginTop: 8, minHeight: sizes.touch, alignItems: 'center', justifyContent: 'center' },
  linkText: { fontSize: 16, fontWeight: '700', color: colors.ink4 },
  maskFrame: { width: '100%', borderRadius: 8, overflow: 'hidden', backgroundColor: colors.field },
  box: { position: 'absolute', backgroundColor: '#000' },
  boxDraft: { opacity: 0.6 },
  maskActions: { flexDirection: 'row', gap: 10, marginTop: 12 },
  smallBtn: {
    flex: 1,
    minHeight: sizes.touch,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallBtnText: { fontSize: 16, fontWeight: '700', color: colors.ink3 },
});
