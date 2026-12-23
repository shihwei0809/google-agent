-- 教育訓練教材索引表
CREATE TABLE IF NOT EXISTS materials (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    filename TEXT UNIQUE NOT NULL,
    title TEXT NOT NULL,
    category TEXT DEFAULT '未分類',
    sort_order INTEGER DEFAULT 999,
    content TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- AI 助教對話紀錄表
CREATE TABLE IF NOT EXISTS chat_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    material_name TEXT,
    question TEXT NOT NULL,
    answer TEXT NOT NULL,
    model TEXT DEFAULT 'gemini-2.5-flash',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_materials_filename ON materials(filename);
CREATE INDEX IF NOT EXISTS idx_chat_logs_material ON chat_logs(material_name);
