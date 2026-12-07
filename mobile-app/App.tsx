import React, { useState, useEffect, useRef } from 'react';
import {
  StyleSheet, Text, View, TextInput, TouchableOpacity, ScrollView,
  Image, ActivityIndicator, Alert, SafeAreaView, StatusBar, Pressable, Share, Platform
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import Svg, { Rect, Text as SvgText } from 'react-native-svg';
import LiveCamera from './LiveCamera';
import type { LiveCameraFrame } from './liveCameraTypes';

const API_BASE = process.env.EXPO_PUBLIC_API_URL || 'http://192.168.1.103:5000';

const CLASS_COLORS: Record<string, string> = {
  bening: '#64748B',
  biru: '#2563EB',
  hijau: '#16A34A',
  kuning: '#D97706',
  putih: '#9333EA',
};
const CLASSES = ['bening', 'biru', 'hijau', 'kuning', 'putih'];
const ROLES = ['Operator', 'Factory Manager', 'Admin'];
const STATUS_FILTERS = ['Semua', 'Pending Verification', 'Verified', 'Needs Revision'];

type LiveDetection = {
  class_id: number;
  class_name: string;
  confidence: number;
  bbox: [number, number, number, number];
};

type ImageSize = {
  width: number;
  height: number;
};

const uploadWebCameraFrame = async (uri: string, token: string, confThresh: string) => {
  const imageUri = uri.startsWith('data:') || uri.startsWith('blob:')
    ? uri
    : `data:image/jpeg;base64,${uri}`;
  const imageResponse = await fetch(imageUri);
  if (!imageResponse.ok) throw new Error('Tidak dapat membaca frame kamera.');

  const formData = new FormData();
  formData.append('image', await imageResponse.blob(), 'camera-frame.jpg');
  formData.append('conf_thresh', confThresh || '0.50');
  const response = await fetch(`${API_BASE}/api/scans/preview`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: formData,
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Gagal menganalisis frame kamera.');
  return data;
};

export default function App() {
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView | null>(null);
  const frameInProgressRef = useRef(false);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<any>(null);
  const [email, setEmail] = useState('operator@bottlevision.local');
  const [password, setPassword] = useState('password');

  const [tab, setTab] = useState<'dashboard' | 'scan' | 'history' | 'review' | 'reports' | 'admin'>('dashboard');
  const [loading, setLoading] = useState(false);

  // State Dashboard, History & Reports
  const [stats, setStats] = useState<any>(null);
  const [dailyStats, setDailyStats] = useState<any[]>([]);
  const [recentScans, setRecentScans] = useState<any[]>([]);
  const [history, setHistory] = useState<any[]>([]);
  const [searchTray, setSearchTray] = useState('');
  const [statusFilter, setStatusFilter] = useState('Semua');

  // State Scan & Review Operator
  const [traysList, setTraysList] = useState<any[]>([]);
  const [activeScan, setActiveScan] = useState<any>(null);
  const [imgLayout, setImgLayout] = useState({ width: 320, height: 240 });
  const [cameraLayout, setCameraLayout] = useState({ width: 0, height: 0 });
  const [liveImageSize, setLiveImageSize] = useState<ImageSize | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [hasInferenceResult, setHasInferenceResult] = useState(false);
  const [liveDetections, setLiveDetections] = useState<LiveDetection[]>([]);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [addMode, setAddMode] = useState(false);
  const [addClass, setAddClass] = useState('bening');
  const [verifyNotes, setVerifyNotes] = useState('');

  // State Admin
  const [usersList, setUsersList] = useState<any[]>([]);
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPass, setNewUserPass] = useState('password');
  const [newUserRole, setNewUserRole] = useState('Operator');
  const [newTrayCode, setNewTrayCode] = useState('');
  const [newTrayDesc, setNewTrayDesc] = useState('');
  const [factoryName, setFactoryName] = useState('');
  const [factoryLoc, setFactoryLoc] = useState('');
  const [activeModel, setActiveModel] = useState('YOLOv8s');
  const [confThresh, setConfThresh] = useState('0.50');
  const [cameraPos, setCameraPos] = useState('Vertical Overhead (Top-Down)');

  const canOperate = user?.role === 'Operator' || user?.role === 'Admin';
  const canReport = user?.role === 'Factory Manager' || user?.role === 'Admin';
  const authHeaders = () => ({ Authorization: `Bearer ${token}` });

  const handleLogin = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Login gagal');
      setToken(data.token);
      setUser(data.user);
      setTab('dashboard');
    } catch (err: any) {
      Alert.alert('Koneksi / Login Gagal', err.message);
    } finally {
      setLoading(false);
    }
  };

  const loadData = async () => {
    if (!token) return;
    try {
      const [dashRes, histRes, setRes, traysRes] = await Promise.all([
        fetch(`${API_BASE}/api/reports/dashboard`, { headers: authHeaders() }),
        fetch(`${API_BASE}/api/scans`, { headers: authHeaders() }),
        fetch(`${API_BASE}/api/settings`, { headers: authHeaders() }),
        fetch(`${API_BASE}/api/trays`, { headers: authHeaders() }),
      ]);
      const dashData = await dashRes.json();
      const histData = await histRes.json();
      const setData = await setRes.json();
      const traysData = await traysRes.json();

      setStats(dashData.overview);
      setDailyStats(Array.isArray(dashData.daily) ? dashData.daily : []);
      setRecentScans(Array.isArray(dashData.recent) ? dashData.recent : []);
      setHistory(Array.isArray(histData) ? histData : []);
      setTraysList(Array.isArray(traysData) ? traysData : []);

      if (setData?.factory) {
        setFactoryName(setData.factory.name || '');
        setFactoryLoc(setData.factory.location || '');
      }
      if (setData?.config) {
        setActiveModel(setData.config.active_model || 'YOLOv8s');
        setConfThresh(String(setData.config.default_conf_thresh ?? 0.5));
        setCameraPos(setData.config.camera_position || 'Vertical Overhead (Top-Down)');
      }

      if (user?.role === 'Admin') {
        const uRes = await fetch(`${API_BASE}/api/auth/users`, { headers: authHeaders() });
        const uData = await uRes.json();
        setUsersList(Array.isArray(uData) ? uData : []);
      }
    } catch (err) {
      console.log('Fetch error:', err);
    }
  };

  useEffect(() => {
    if (token && user) loadData();
  }, [token, user]);

  // Factory Manager / Reports Export CSV
  const handleExportCsv = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/reports/export/csv`, { headers: authHeaders() });
      const csvText = await res.text();
      if (!res.ok) throw new Error('Gagal mengunduh data CSV');

      await Share.share({
        title: 'Laporan Produksi BottleVision (CSV)',
        message: csvText,
      });
    } catch (err: any) {
      Alert.alert('Export Gagal', err.message);
    } finally {
      setLoading(false);
    }
  };

  // Admin Handlers
  const handleCreateUser = async () => {
    if (!newUserName || !newUserEmail || !newUserPass) {
      return Alert.alert('Validasi', 'Nama, email, dan password wajib diisi.');
    }
    try {
      const res = await fetch(`${API_BASE}/api/auth/users`, {
        method: 'POST',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newUserName, email: newUserEmail, password: newUserPass, role: newUserRole }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message);
      setNewUserName('');
      setNewUserEmail('');
      Alert.alert('Berhasil', `Akun ${data.name} (${data.role}) ditambahkan.`);
      loadData();
    } catch (err: any) {
      Alert.alert('Gagal', err.message);
    }
  };

  const handleDeleteUser = async (id: number, name: string) => {
    Alert.alert('Hapus Pengguna', `Hapus akun ${name}?`, [
      { text: 'Batal', style: 'cancel' },
      {
        text: 'Hapus',
        style: 'destructive',
        onPress: async () => {
          const res = await fetch(`${API_BASE}/api/auth/users/${id}`, { method: 'DELETE', headers: authHeaders() });
          if (res.ok) loadData();
        },
      },
    ]);
  };

  const handleCreateTray = async () => {
    if (!newTrayCode) return Alert.alert('Validasi', 'Kode tray wajib diisi.');
    try {
      const res = await fetch(`${API_BASE}/api/trays`, {
        method: 'POST',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ tray_code: newTrayCode, description: newTrayDesc }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message);
      setNewTrayCode('');
      setNewTrayDesc('');
      Alert.alert('Berhasil', `Tray ${data.tray_code} terdaftar.`);
      loadData();
    } catch (err: any) {
      Alert.alert('Gagal', err.message);
    }
  };

  const handleSaveSettings = async () => {
    const confidence = Number(confThresh);
    if (!Number.isFinite(confidence) || confidence < 0.10 || confidence > 0.95) {
      return Alert.alert('Validasi', 'Confidence threshold harus berada di antara 0.10 dan 0.95.');
    }

    try {
      const res = await fetch(`${API_BASE}/api/settings`, {
        method: 'PUT',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          factory_name: factoryName,
          factory_location: factoryLoc,
          active_model: activeModel,
          default_conf_thresh: confidence,
          camera_position: cameraPos,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message);
      Alert.alert('Tersimpan', 'Konfigurasi pabrik & AI diperbarui.');
    } catch (err: any) {
      Alert.alert('Gagal', err.message);
    }
  };

  // Operator Handlers
  const requestCameraAccess = async () => {
    setLiveError(null);
    try {
      const permission = await requestCameraPermission();
      if (!permission.granted) setLiveError('Izin kamera belum diberikan.');
    } catch (err: any) {
      setLiveError(err.message || 'Tidak dapat meminta izin kamera.');
    }
  };

  const analyzeNativeFrame = async (frame: LiveCameraFrame) => {
    if (!token || tab !== 'scan' || frameInProgressRef.current) return;

    frameInProgressRef.current = true;
    try {
      const response = await fetch(`${API_BASE}/api/scans/preview/frame`, {
        method: 'POST',
        headers: {
          ...authHeaders(),
          'Content-Type': 'application/octet-stream',
          'X-Frame-Width': String(frame.width),
          'X-Frame-Height': String(frame.height),
          'X-Frame-Bytes-Per-Row': String(frame.bytesPerRow),
          'X-Frame-Pixel-Format': frame.pixelFormat,
          'X-Confidence-Threshold': confThresh || '0.50',
        },
        body: frame.data,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Gagal menganalisis frame kamera.');

      setLiveDetections(Array.isArray(result.detections) ? result.detections : []);
      if (result.image_size?.width > 0 && result.image_size?.height > 0) {
        setLiveImageSize(result.image_size);
      }
      setHasInferenceResult(true);
      setLiveError(null);
    } catch (err: any) {
      setLiveError(err.message || 'Gagal menganalisis frame kamera.');
    } finally {
      frameInProgressRef.current = false;
    }
  };

  useEffect(() => {
    if (tab !== 'scan') {
      setCameraReady(false);
      setHasInferenceResult(false);
      setLiveDetections([]);
      setLiveImageSize(null);
      setLiveError(null);
    }
  }, [tab]);

  useEffect(() => {
    if (Platform.OS !== 'web' || tab !== 'scan' || !cameraPermission?.granted || !cameraReady || !token) return;

    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const scheduleNextFrame = (delay: number) => {
      timer = setTimeout(captureAndAnalyze, delay);
    };
    const captureAndAnalyze = async () => {
      if (!active) return;
      if (frameInProgressRef.current || !cameraRef.current) {
        scheduleNextFrame(250);
        return;
      }

      frameInProgressRef.current = true;
      try {
        const frame = await cameraRef.current.takePictureAsync({ quality: 0.35, shutterSound: false });
        const result = await uploadWebCameraFrame(frame.uri, token, confThresh);
        if (active) {
          setLiveDetections(Array.isArray(result.detections) ? result.detections : []);
          if (result.image_size?.width > 0 && result.image_size?.height > 0) {
            setLiveImageSize(result.image_size);
          }
          setHasInferenceResult(true);
          setLiveError(null);
        }
      } catch (err: any) {
        if (active) setLiveError(err.message || 'Gagal menganalisis frame kamera.');
      } finally {
        frameInProgressRef.current = false;
        if (active) scheduleNextFrame(800);
      }
    };

    scheduleNextFrame(300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [tab, cameraPermission?.granted, cameraReady, token, confThresh]);

  const primaryDetection = liveDetections.reduce<LiveDetection | null>((best, detection) => (
    !best || detection.confidence > best.confidence ? detection : best
  ), null);

  const openScanDetail = async (scanId: number) => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/scans/${scanId}`, { headers: authHeaders() });
      const data = await res.json();
      setActiveScan(data);
      setVerifyNotes('');
      setAddMode(false);
      setTab('review');
    } catch (err: any) {
      Alert.alert('Error', err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleCorrection = async (
    action_type: 'DELETE' | 'UPDATE_CLASS' | 'ADD',
    detection_id?: number,
    new_class_name?: string,
    bbox?: number[]
  ) => {
    if (!activeScan) return;
    try {
      const res = await fetch(`${API_BASE}/api/scans/${activeScan.scan.id}/correct`, {
        method: 'POST',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ action_type, detection_id, new_class_name, bbox }),
      });
      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.message || 'Gagal menyimpan koreksi');
      }
      await openScanDetail(activeScan.scan.id);
      loadData();
    } catch (err: any) {
      Alert.alert('Gagal Koreksi', err.message);
    }
  };

  const handleTapImageToAdd = (evt: any) => {
    if (!addMode || !canOperate || !activeScan) return;
    const { locationX, locationY } = evt.nativeEvent;
    const scaleX = activeScan.scan.image_width / imgLayout.width;
    const scaleY = activeScan.scan.image_height / imgLayout.height;

    const centerX = locationX * scaleX;
    const centerY = locationY * scaleY;
    const halfW = activeScan.scan.image_width * 0.06;
    const halfH = activeScan.scan.image_height * 0.08;

    const bbox = [
      Math.max(0, Math.round(centerX - halfW)),
      Math.max(0, Math.round(centerY - halfH)),
      Math.min(activeScan.scan.image_width, Math.round(centerX + halfW)),
      Math.min(activeScan.scan.image_height, Math.round(centerY + halfH)),
    ];

    handleCorrection('ADD', undefined, addClass, bbox);
  };

  const handleVerify = async (status: 'Verified' | 'Needs Revision') => {
    if (!activeScan) return;
    try {
      const res = await fetch(`${API_BASE}/api/scans/${activeScan.scan.id}/verify`, {
        method: 'POST',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, notes: verifyNotes.trim() }),
      });
      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.message || 'Gagal verifikasi');
      }
      Alert.alert('Tersimpan', `Status tray diubah menjadi ${status}`);
      await openScanDetail(activeScan.scan.id);
      loadData();
    } catch (err: any) {
      Alert.alert('Gagal Verifikasi', err.message);
    }
  };

  if (!token) {
    return (
      <SafeAreaView style={styles.authContainer}>
        <StatusBar barStyle="dark-content" />
        <Text style={styles.brand}>BottleVision</Text>
        <Text style={styles.subtitle}>Automated PET Bottle Tray Inspection</Text>

        <View style={styles.card}>
          <Text style={styles.label}>Email</Text>
          <TextInput style={styles.input} value={email} onChangeText={setEmail} autoCapitalize="none" />
          <Text style={styles.label}>Password</Text>
          <TextInput style={styles.input} value={password} onChangeText={setPassword} secureTextEntry />

          <TouchableOpacity style={styles.primaryBtn} onPress={handleLogin} disabled={loading}>
            {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryBtnText}>Masuk</Text>}
          </TouchableOpacity>
          <Text style={styles.hint}>
            Manager: manager@bottlevision.local • Operator: operator@bottlevision.local • Admin: admin@bottlevision.local
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  const navTabs: Array<'dashboard' | 'scan' | 'history' | 'reports' | 'admin'> =
    user?.role === 'Admin'
      ? ['dashboard', 'scan', 'history', 'reports', 'admin']
      : user?.role === 'Operator'
      ? ['dashboard', 'scan', 'history']
      : ['dashboard', 'history', 'reports'];

  const totalBottles = Math.max(stats?.total_bottles ?? 0, 1);
  const filteredHistory = history.filter((item) => {
    const matchCode = item.tray_code.toLowerCase().includes(searchTray.trim().toLowerCase());
    const matchStatus = statusFilter === 'Semua' || item.status === statusFilter;
    return matchCode && matchStatus;
  });

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>BottleVision</Text>
          <Text style={styles.headerSub}>{user?.name} • {user?.role}</Text>
        </View>
        <TouchableOpacity onPress={() => { setToken(null); setUser(null); }}>
          <Text style={styles.logoutText}>Keluar</Text>
        </TouchableOpacity>
      </View>

      <ScrollView style={styles.content} contentContainerStyle={{ paddingBottom: 32 }}>
        {tab === 'dashboard' && (
          <View>
            <Text style={styles.sectionTitle}>Ringkasan Produksi ({factoryName || 'Pabrik'})</Text>
            <View style={styles.row}>
              <View style={[styles.statBox, { marginRight: 6 }]}>
                <Text style={styles.statNum}>{stats?.total_trays ?? 0}</Text>
                <Text style={styles.statLabel}>Total Tray</Text>
              </View>
              <View style={[styles.statBox, { marginHorizontal: 6 }]}>
                <Text style={styles.statNum}>{stats?.total_bottles ?? 0}</Text>
                <Text style={styles.statLabel}>Total Botol</Text>
              </View>
              <View style={[styles.statBox, { marginLeft: 6 }]}>
                <Text style={[styles.statNum, { color: '#D97706' }]}>{stats?.pending_count ?? 0}</Text>
                <Text style={styles.statLabel}>Menunggu</Text>
              </View>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Distribusi Warna Botol</Text>
              {CLASSES.map((c) => {
                const count = stats?.[c] ?? 0;
                const pct = stats?.total_bottles ? Math.round((count / totalBottles) * 100) : 0;
                return (
                  <View key={c} style={{ marginBottom: 12 }}>
                    <View style={[styles.colorRow, { borderBottomWidth: 0, paddingVertical: 2 }]}>
                      <View style={styles.colorLeft}>
                        <View style={[styles.dot, { backgroundColor: CLASS_COLORS[c] }]} />
                        <Text style={styles.colorName}>{c.toUpperCase()}</Text>
                      </View>
                      <Text style={styles.colorCount}>{count} botol ({pct}%)</Text>
                    </View>
                    <View style={styles.barTrack}>
                      <View style={[styles.barFill, { width: `${pct}%`, backgroundColor: CLASS_COLORS[c] }]} />
                    </View>
                  </View>
                );
              })}
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Aktivitas Scan Terbaru</Text>
              {recentScans.length === 0 ? (
                <Text style={styles.metaText}>Belum ada aktivitas scan.</Text>
              ) : (
                recentScans.map((r) => (
                  <TouchableOpacity key={r.id} style={styles.colorRow} onPress={() => openScanDetail(r.id)}>
                    <View>
                      <Text style={{ fontWeight: '700', color: '#0F172A' }}>{r.tray_code} ({r.total_bottles} botol)</Text>
                      <Text style={styles.metaText}>{r.operator_name || '-'} • {new Date(r.scanned_at).toLocaleDateString()}</Text>
                    </View>
                    <Text style={[styles.badge, r.status === 'Verified' ? styles.badgeOk : styles.badgeWarn]}>
                      {r.status}
                    </Text>
                  </TouchableOpacity>
                ))
              )}
            </View>

            {canOperate ? (
              <TouchableOpacity style={styles.primaryBtn} onPress={() => setTab('scan')}>
                <Text style={styles.primaryBtnText}>+ Mulai Scan Tray Baru</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity style={styles.primaryBtn} onPress={() => setTab('reports')}>
                <Text style={styles.primaryBtnText}>Buka Laporan Produksi</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {tab === 'scan' && canOperate && (
          <View>
            <Text style={styles.sectionTitle}>Deteksi Warna Botol Live</Text>
            <View style={styles.card}>
              <Text style={styles.label}>Arahkan satu botol ke kamera belakang</Text>
              {Platform.OS === 'web' && !cameraPermission ? (
                <View style={styles.cameraPermissionBox}>
                  <ActivityIndicator color="#0F172A" />
                  <Text style={styles.cameraMessage}>Memeriksa izin kamera...</Text>
                </View>
              ) : Platform.OS === 'web' && cameraPermission?.granted === false ? (
                <View style={styles.cameraPermissionBox}>
                  <Text style={styles.cameraMessage}>Izinkan akses kamera untuk memulai deteksi langsung.</Text>
                  <TouchableOpacity style={styles.primaryBtn} onPress={requestCameraAccess}>
                    <Text style={styles.primaryBtnText}>Aktifkan Kamera</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <View
                  style={styles.cameraPreview}
                  onLayout={(event) => {
                    const { width, height } = event.nativeEvent.layout;
                    setCameraLayout({ width, height });
                  }}
                >
                  {Platform.OS === 'web' ? (
                    <CameraView
                      ref={cameraRef}
                      style={styles.cameraView}
                      facing="back"
                      onCameraReady={() => {
                        setCameraReady(true);
                        setLiveError(null);
                      }}
                      onMountError={(event) => {
                        setCameraReady(false);
                        setLiveError(event.message);
                      }}
                    />
                  ) : (
                    <LiveCamera
                      active={tab === 'scan' && canOperate}
                      onCameraFrame={analyzeNativeFrame}
                      onReady={() => {
                        setCameraReady(true);
                        setLiveError(null);
                      }}
                      onError={(message) => setLiveError(message)}
                    />
                  )}
                  {liveImageSize && cameraLayout.width > 0 && cameraLayout.height > 0 && (
                    <Svg
                      style={StyleSheet.absoluteFill}
                      width={cameraLayout.width}
                      height={cameraLayout.height}
                      pointerEvents="none"
                    >
                      {liveDetections.map((detection, index) => {
                        const scale = Math.max(
                          cameraLayout.width / liveImageSize.width,
                          cameraLayout.height / liveImageSize.height
                        );
                        const offsetX = (cameraLayout.width - liveImageSize.width * scale) / 2;
                        const offsetY = (cameraLayout.height - liveImageSize.height * scale) / 2;
                        const [x1, y1, x2, y2] = detection.bbox;
                        const x = x1 * scale + offsetX;
                        const y = y1 * scale + offsetY;
                        const width = (x2 - x1) * scale;
                        const height = (y2 - y1) * scale;
                        const color = CLASS_COLORS[detection.class_name] || '#22C55E';
                        const label = `${detection.class_name} ${(detection.confidence * 100).toFixed(0)}%`;
                        const labelWidth = Math.max(76, label.length * 7);
                        return (
                          <React.Fragment key={`${detection.class_id}-${index}`}>
                            <Rect x={x} y={y} width={width} height={height} stroke={color} strokeWidth={3} fill="transparent" />
                            <Rect x={x} y={Math.max(0, y - 22)} width={labelWidth} height={22} fill={color} rx={4} />
                            <SvgText x={x + 5} y={Math.max(15, y - 7)} fill="#FFFFFF" fontSize="12" fontWeight="bold">
                              {label}
                            </SvgText>
                          </React.Fragment>
                        );
                      })}
                    </Svg>
                  )}
                  {cameraReady && (
                    <View style={styles.liveBadge}>
                      <View style={styles.liveDot} />
                      <Text style={styles.liveBadgeText}>LIVE</Text>
                    </View>
                  )}
                </View>
              )}

              <View style={styles.liveResultCard}>
                {primaryDetection ? (
                  <>
                    <Text style={styles.liveResultTitle}>Warna terdeteksi</Text>
                    <View style={styles.liveResultValue}>
                      <View
                        style={[
                          styles.liveColorDot,
                          { backgroundColor: CLASS_COLORS[primaryDetection.class_name] || '#64748B' },
                        ]}
                      />
                      <Text style={styles.liveColorName}>{primaryDetection.class_name.toUpperCase()}</Text>
                    </View>
                    <Text style={styles.liveConfidence}>
                      Keyakinan model: {(primaryDetection.confidence * 100).toFixed(1)}%
                    </Text>
                  </>
                ) : (
                  <Text style={styles.cameraMessage}>
                    {hasInferenceResult
                      ? 'Belum ada botol terdeteksi. Dekatkan botol dan pastikan pencahayaan cukup.'
                      : 'Arahkan satu botol ke kamera untuk mulai mendeteksi.'}
                  </Text>
                )}
                {liveError && <Text style={styles.liveError}>{liveError}</Text>}
              </View>
              <Text style={styles.metaText}>
                {Platform.OS === 'web'
                  ? 'Frame dianalisis berkala. Hasil tidak disimpan.'
                  : 'Pratinjau tetap live; AI menganalisis frame berkala (maks. tiap 0,7 detik). Hasil tidak disimpan.'}
              </Text>
            </View>
          </View>
        )}

        {tab === 'history' && (
          <View>
            <Text style={styles.sectionTitle}>Riwayat Scan Tray</Text>
            <TextInput
              style={styles.input}
              value={searchTray}
              onChangeText={setSearchTray}
              placeholder="Cari kode tray (misal: TR-001)..."
            />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
              <View style={styles.chipRow}>
                {STATUS_FILTERS.map((st) => (
                  <TouchableOpacity
                    key={st}
                    style={[styles.chip, statusFilter === st && { backgroundColor: '#0F172A', borderColor: '#0F172A' }]}
                    onPress={() => setStatusFilter(st)}
                  >
                    <Text style={{ color: statusFilter === st ? '#fff' : '#0F172A', fontWeight: '700', fontSize: 12 }}>
                      {st}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>

            {filteredHistory.map((item) => (
              <TouchableOpacity key={item.id} style={styles.card} onPress={() => openScanDetail(item.id)}>
                <View style={styles.historyHeader}>
                  <Text style={styles.trayTitle}>{item.tray_code}</Text>
                  <Text style={[styles.badge, item.status === 'Verified' ? styles.badgeOk : styles.badgeWarn]}>
                    {item.status}
                  </Text>
                </View>
                <Text style={styles.metaText}>
                  Total: {item.total_bottles} botol • Operator: {item.operator_name || '-'} • {new Date(item.scanned_at).toLocaleString()}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {tab === 'reports' && canReport && (
          <View>
            <Text style={styles.sectionTitle}>Reports & Export Data</Text>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Rekapitulasi Keseluruhan</Text>
              <Text style={styles.metaText}>
                Verified: {stats?.verified_count ?? 0} tray • Pending: {stats?.pending_count ?? 0} tray • Total: {stats?.total_bottles ?? 0} botol
              </Text>
              <TouchableOpacity style={styles.primaryBtn} onPress={handleExportCsv} disabled={loading}>
                {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryBtnText}>Export / Bagikan Laporan CSV</Text>}
              </TouchableOpacity>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Rekapitulasi Harian (Per Tanggal)</Text>
              {dailyStats.length === 0 ? (
                <Text style={styles.metaText}>Belum ada data harian.</Text>
              ) : (
                dailyStats.map((d) => (
                  <View key={d.scan_date} style={styles.detItem}>
                    <View style={styles.historyHeader}>
                      <Text style={{ fontWeight: '700', color: '#0F172A' }}>{d.scan_date}</Text>
                      <Text style={styles.badgeOk}>{d.tray_count} Tray • {d.total_bottles} Botol</Text>
                    </View>
                    <Text style={styles.metaText}>
                      Bening: {d.bening} | Biru: {d.biru} | Hijau: {d.hijau} | Kuning: {d.kuning} | Putih: {d.putih}
                    </Text>
                  </View>
                ))
              )}
            </View>
          </View>
        )}

        {tab === 'review' && activeScan && (
          <View>
            <Text style={styles.sectionTitle}>Hasil Analisis: {activeScan.scan.tray_code}</Text>
            <Text style={styles.metaText}>Status: {activeScan.scan.status} • Model: {activeScan.scan.model_name}</Text>

            {canOperate && (
              <View style={styles.card}>
                <View style={styles.historyHeader}>
                  <Text style={styles.cardTitle}>Tambah Botol Terlewat (Manual)</Text>
                  <TouchableOpacity
                    style={[styles.miniBtn, addMode && { backgroundColor: '#0F172A' }]}
                    onPress={() => setAddMode(!addMode)}
                  >
                    <Text style={[styles.miniBtnText, addMode && { color: '#fff' }]}>
                      {addMode ? 'Mode Tap Aktif' : '+ Aktifkan Mode Tap'}
                    </Text>
                  </TouchableOpacity>
                </View>
                {addMode && (
                  <View>
                    <Text style={styles.metaText}>Pilih warna, lalu ketuk posisi botol yang terlewat pada foto di bawah:</Text>
                    <View style={styles.chipRow}>
                      {CLASSES.map((c) => (
                        <TouchableOpacity
                          key={c}
                          style={[styles.chip, addClass === c && { backgroundColor: CLASS_COLORS[c], borderColor: CLASS_COLORS[c] }]}
                          onPress={() => setAddClass(c)}
                        >
                          <Text style={{ color: addClass === c ? '#fff' : CLASS_COLORS[c], fontWeight: '700', fontSize: 12 }}>
                            {c}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                )}
              </View>
            )}

            <Pressable
              style={styles.canvasWrapper}
              onPress={handleTapImageToAdd}
              onLayout={(e) => {
                const w = e.nativeEvent.layout.width;
                const ratio = activeScan.scan.image_height / activeScan.scan.image_width;
                setImgLayout({ width: w, height: w * ratio });
              }}
            >
              <Image
                source={{ uri: `${API_BASE}${activeScan.scan.image_path}` }}
                style={{ width: imgLayout.width, height: imgLayout.height, borderRadius: 8 }}
              />
              <Svg style={StyleSheet.absoluteFill} width={imgLayout.width} height={imgLayout.height} pointerEvents="none">
                {activeScan.detections.map((d: any) => {
                  const scaleX = imgLayout.width / activeScan.scan.image_width;
                  const scaleY = imgLayout.height / activeScan.scan.image_height;
                  const x = d.bbox_x1 * scaleX;
                  const y = d.bbox_y1 * scaleY;
                  const w = (d.bbox_x2 - d.bbox_x1) * scaleX;
                  const h = (d.bbox_y2 - d.bbox_y1) * scaleY;
                  const color = CLASS_COLORS[d.class_name] || '#111827';
                  return (
                    <React.Fragment key={d.id}>
                      <Rect x={x} y={y} width={w} height={h} stroke={color} strokeWidth={2} fill="transparent" />
                      <SvgText x={x + 2} y={Math.max(y - 4, 12)} fill={color} fontSize="11" fontWeight="bold">
                        {`${d.class_name} ${(Number(d.confidence) * 100).toFixed(0)}%`}
                      </SvgText>
                    </React.Fragment>
                  );
                })}
              </Svg>
            </Pressable>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Ringkasan Hitung ({activeScan.summary?.total_bottles ?? 0} Botol)</Text>
              <View style={styles.chipRow}>
                {CLASSES.map((c) => (
                  <View key={c} style={[styles.chip, { borderColor: CLASS_COLORS[c] }]}>
                    <Text style={{ color: CLASS_COLORS[c], fontWeight: '700', fontSize: 12 }}>
                      {c}: {activeScan.summary?.[`${c}_count`] ?? 0}
                    </Text>
                  </View>
                ))}
              </View>
            </View>

            {canOperate && (
              <>
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Koreksi Deteksi ({activeScan.detections.length} item)</Text>
                  {activeScan.detections.map((d: any, idx: number) => (
                    <View key={d.id} style={styles.detItem}>
                      <Text style={{ fontWeight: '600' }}>
                        #{idx + 1} {d.class_name.toUpperCase()} ({(Number(d.confidence) * 100).toFixed(0)}%)
                      </Text>
                      <View style={styles.detActions}>
                        {CLASSES.filter((c) => c !== d.class_name).map((c) => (
                          <TouchableOpacity key={c} style={styles.miniBtn} onPress={() => handleCorrection('UPDATE_CLASS', d.id, c)}>
                            <Text style={styles.miniBtnText}>{c}</Text>
                          </TouchableOpacity>
                        ))}
                        <TouchableOpacity style={[styles.miniBtn, { backgroundColor: '#FEE2E2' }]} onPress={() => handleCorrection('DELETE', d.id)}>
                          <Text style={[styles.miniBtnText, { color: '#DC2626' }]}>Hapus</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ))}
                </View>

                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Verifikasi Operator</Text>
                  <Text style={styles.label}>Catatan Verifikasi (Opsional)</Text>
                  <TextInput
                    style={styles.input}
                    value={verifyNotes}
                    onChangeText={setVerifyNotes}
                    placeholder="Contoh: Semua botol sudah sesuai hitungan fisik"
                  />
                  <View style={styles.row}>
                    <TouchableOpacity style={[styles.primaryBtn, { flex: 1, marginRight: 6, backgroundColor: '#16A34A' }]} onPress={() => handleVerify('Verified')}>
                      <Text style={styles.primaryBtnText}>Verifikasi Sah</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={[styles.primaryBtn, { flex: 1, marginLeft: 6, backgroundColor: '#D97706' }]} onPress={() => handleVerify('Needs Revision')}>
                      <Text style={styles.primaryBtnText}>Perlu Revisi</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </>
            )}

            {activeScan.verifications?.length > 0 && (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Log Verifikasi</Text>
                {activeScan.verifications.map((v: any) => (
                  <View key={v.id} style={styles.detItem}>
                    <Text style={{ fontWeight: '700', color: '#0F172A' }}>{v.status} • oleh {v.verifier_name || 'Operator'}</Text>
                    {v.notes ? <Text style={styles.metaText}>Catatan: {v.notes}</Text> : null}
                  </View>
                ))}
              </View>
            )}
          </View>
        )}

        {tab === 'admin' && user?.role === 'Admin' && (
          <View>
            <Text style={styles.sectionTitle}>Settings & Users (Admin)</Text>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Informasi Pabrik & Konfigurasi AI</Text>
              <Text style={styles.label}>Nama Pabrik</Text>
              <TextInput style={styles.input} value={factoryName} onChangeText={setFactoryName} />
              <Text style={styles.label}>Lokasi Pabrik</Text>
              <TextInput style={styles.input} value={factoryLoc} onChangeText={setFactoryLoc} />
              <Text style={styles.label}>Posisi Kamera</Text>
              <TextInput style={styles.input} value={cameraPos} onChangeText={setCameraPos} />
              <Text style={styles.label}>Default Confidence Threshold (0.10 - 0.95)</Text>
              <TextInput style={styles.input} value={confThresh} onChangeText={setConfThresh} keyboardType="numeric" />
              <Text style={styles.metaText}>Model Inference Aktif: {activeModel}</Text>
              <TouchableOpacity style={styles.primaryBtn} onPress={handleSaveSettings}>
                <Text style={styles.primaryBtnText}>Simpan Konfigurasi</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Master Data Tray ({traysList.length} tray)</Text>
              <Text style={styles.label}>Kode Tray Baru</Text>
              <TextInput style={styles.input} value={newTrayCode} onChangeText={setNewTrayCode} placeholder="TR-004" />
              <Text style={styles.label}>Deskripsi</Text>
              <TextInput style={styles.input} value={newTrayDesc} onChangeText={setNewTrayDesc} placeholder="Tray Jalur Sortir B" />
              <TouchableOpacity style={styles.outlineBtn} onPress={handleCreateTray}>
                <Text style={styles.outlineBtnText}>+ Daftarkan Tray</Text>
              </TouchableOpacity>
              {traysList.map((t) => (
                <View key={t.id} style={styles.colorRow}>
                  <Text style={{ fontWeight: '700', color: '#0F172A' }}>{t.tray_code}</Text>
                  <Text style={styles.metaText}>{t.description || '-'}</Text>
                </View>
              ))}
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Manajemen Akun Pengguna ({usersList.length} akun)</Text>
              <Text style={styles.label}>Nama Lengkap</Text>
              <TextInput style={styles.input} value={newUserName} onChangeText={setNewUserName} placeholder="Budi Santoso" />
              <Text style={styles.label}>Email</Text>
              <TextInput style={styles.input} value={newUserEmail} onChangeText={setNewUserEmail} autoCapitalize="none" placeholder="budi@bottlevision.local" />
              <Text style={styles.label}>Password Awal</Text>
              <TextInput style={styles.input} value={newUserPass} onChangeText={setNewUserPass} secureTextEntry />
              <Text style={styles.label}>Pilih Role</Text>
              <View style={styles.chipRow}>
                {ROLES.map((r) => (
                  <TouchableOpacity
                    key={r}
                    style={[styles.chip, newUserRole === r && { backgroundColor: '#0F172A', borderColor: '#0F172A' }]}
                    onPress={() => setNewUserRole(r)}
                  >
                    <Text style={{ color: newUserRole === r ? '#fff' : '#0F172A', fontWeight: '700', fontSize: 12 }}>{r}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <TouchableOpacity style={[styles.primaryBtn, { marginTop: 12 }]} onPress={handleCreateUser}>
                <Text style={styles.primaryBtnText}>+ Tambah Akun Pengguna</Text>
              </TouchableOpacity>

              <View style={{ marginTop: 14 }}>
                {usersList.map((u) => (
                  <View key={u.id} style={styles.detItem}>
                    <View style={styles.historyHeader}>
                      <Text style={{ fontWeight: '700', color: '#0F172A' }}>{u.name}</Text>
                      <Text style={styles.badgeOk}>{u.role}</Text>
                    </View>
                    <View style={styles.historyHeader}>
                      <Text style={styles.metaText}>{u.email}</Text>
                      {u.id !== user.id && (
                        <TouchableOpacity onPress={() => handleDeleteUser(u.id, u.name)}>
                          <Text style={{ color: '#DC2626', fontSize: 12, fontWeight: '600' }}>Hapus</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                ))}
              </View>
            </View>
          </View>
        )}
      </ScrollView>

      <View style={[styles.navBar, { paddingBottom: Platform.OS === 'android' ? 44 : 12 }]}>
        {navTabs.map((t) => (
          <TouchableOpacity key={t} style={styles.navItem} onPress={() => setTab(t)}>
            <Text style={[styles.navText, tab === t && styles.navTextActive]}>
              {t === 'dashboard' ? 'Dashboard' : t === 'scan' ? 'Scan' : t === 'history' ? 'Riwayat' : t === 'reports' ? 'Reports' : 'Settings'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  authContainer: { flex: 1, backgroundColor: '#F8FAFC', justifyContent: 'center', padding: 24 },
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  brand: { fontSize: 32, fontWeight: '800', color: '#0F172A', textAlign: 'center' },
  subtitle: { fontSize: 14, color: '#64748B', textAlign: 'center', marginBottom: 24 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, backgroundColor: '#fff', borderBottomWidth: 1, borderColor: '#E2E8F0' },
  headerTitle: { fontSize: 20, fontWeight: '800', color: '#0F172A' },
  headerSub: { fontSize: 12, color: '#64748B' },
  logoutText: { color: '#DC2626', fontWeight: '600' },
  content: { flex: 1, padding: 16 },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: '#0F172A', marginBottom: 12 },
  card: { backgroundColor: '#fff', borderRadius: 12, padding: 16, marginBottom: 14, borderWidth: 1, borderColor: '#E2E8F0' },
  cardTitle: { fontSize: 15, fontWeight: '700', color: '#0F172A', marginBottom: 10 },
  label: { fontSize: 13, fontWeight: '600', color: '#334155', marginBottom: 6 },
  input: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, padding: 10, marginBottom: 12, backgroundColor: '#fff' },
  primaryBtn: { backgroundColor: '#0F172A', padding: 14, borderRadius: 10, alignItems: 'center', marginTop: 4 },
  primaryBtnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  outlineBtn: { flex: 1, borderWidth: 1, borderColor: '#0F172A', padding: 12, borderRadius: 10, alignItems: 'center', marginBottom: 12 },
  outlineBtnText: { color: '#0F172A', fontWeight: '700' },
  hint: { fontSize: 11, color: '#64748B', textAlign: 'center', marginTop: 12 },
  row: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 },
  statBox: { flex: 1, backgroundColor: '#fff', padding: 14, borderRadius: 12, borderWidth: 1, borderColor: '#E2E8F0' },
  statNum: { fontSize: 24, fontWeight: '800', color: '#0F172A' },
  statLabel: { fontSize: 12, color: '#64748B', marginTop: 4 },
  colorRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1, borderColor: '#F1F5F9' },
  colorLeft: { flexDirection: 'row', alignItems: 'center' },
  dot: { width: 10, height: 10, borderRadius: 5, marginRight: 8 },
  colorName: { fontSize: 13, fontWeight: '600', color: '#334155' },
  colorCount: { fontSize: 13, fontWeight: '700', color: '#0F172A' },
  barTrack: { height: 6, backgroundColor: '#F1F5F9', borderRadius: 3, overflow: 'hidden', marginTop: 4 },
  barFill: { height: '100%', borderRadius: 3 },
  previewImg: { width: '100%', height: 220, borderRadius: 8, marginBottom: 12, backgroundColor: '#F1F5F9' },
  cameraPreview: { width: '100%', height: 340, borderRadius: 10, overflow: 'hidden', backgroundColor: '#0F172A', position: 'relative' },
  cameraView: { flex: 1 },
  cameraPermissionBox: { minHeight: 180, justifyContent: 'center', alignItems: 'center', padding: 20, borderRadius: 10, backgroundColor: '#F1F5F9' },
  cameraMessage: { color: '#475569', textAlign: 'center', fontSize: 14, marginVertical: 8 },
  liveBadge: { position: 'absolute', top: 12, left: 12, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 20, backgroundColor: '#0F172A' },
  liveDot: { width: 8, height: 8, borderRadius: 4, marginRight: 6, backgroundColor: '#22C55E' },
  liveBadgeText: { color: '#fff', fontSize: 11, fontWeight: '800' },
  liveResultCard: { marginTop: 12, padding: 14, borderRadius: 10, backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0', alignItems: 'center' },
  liveResultTitle: { color: '#64748B', fontSize: 12, fontWeight: '700', textTransform: 'uppercase' },
  liveResultValue: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
  liveColorDot: { width: 16, height: 16, borderRadius: 8, marginRight: 8 },
  liveColorName: { color: '#0F172A', fontSize: 24, fontWeight: '800' },
  liveConfidence: { color: '#475569', fontSize: 13, marginTop: 4 },
  liveError: { color: '#B91C1C', fontSize: 12, textAlign: 'center', marginTop: 6 },
  historyHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  trayTitle: { fontSize: 16, fontWeight: '700', color: '#0F172A' },
  badge: { fontSize: 11, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, overflow: 'hidden' },
  badgeOk: { backgroundColor: '#DCFCE7', color: '#166534', fontSize: 11, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, overflow: 'hidden' },
  badgeWarn: { backgroundColor: '#FEF3C7', color: '#92400E' },
  metaText: { fontSize: 12, color: '#64748B', marginBottom: 8 },
  canvasWrapper: { width: '100%', marginVertical: 10, position: 'relative', backgroundColor: '#E2E8F0', borderRadius: 8 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  detItem: { paddingVertical: 8, borderBottomWidth: 1, borderColor: '#F1F5F9' },
  detActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  miniBtn: { backgroundColor: '#F1F5F9', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
  miniBtnText: { fontSize: 11, fontWeight: '600', color: '#334155' },
  navBar: { flexDirection: 'row', backgroundColor: '#fff', borderTopWidth: 1, borderColor: '#E2E8F0', paddingVertical: 12 },
  navItem: { flex: 1, alignItems: 'center' },
  navText: { fontSize: 12, fontWeight: '600', color: '#64748B' },
  navTextActive: { color: '#0F172A', fontWeight: '800' },
});