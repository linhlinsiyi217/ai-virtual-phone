"use client";

import { useEffect, useState } from "react";
import { PageShell } from "@/components/ui/page-shell";
import { loadCharacters } from "@/lib/character-storage";
import { resolveUserIdentity } from "@/lib/settings-storage";
import {
  WALLET_UPDATED_EVENT,
  loadWalletState,
  saveWalletState,
  formatCurrencyAmount,
} from "@/lib/wallet-storage";
import type { WalletCurrency, WalletState } from "@/lib/wallet-types";
import { settleWalletFixedRules } from "@/lib/wallet-life-generation";
import { WalletFixedRuleEditor } from "@/components/chat/wallet-fixed-rule-editor";
import { WalletResetControl } from "@/components/chat/wallet-reset-control";

const CURRENCY_NAMES: Record<string, string> = {
  CNY: "人民币", KRW: "韩元", JPY: "日元", USD: "美元",
  EUR: "欧元", HKD: "港币", TWD: "新台币", AUD: "澳元",
};
const BANKS: Record<string, string> = {
  CNY: "中国银行", KRW: "新韩银行", JPY: "三菱UFJ银行", USD: "Chase",
  EUR: "BNP Paribas", HKD: "汇丰银行", TWD: "中国信托", AUD: "Commonwealth Bank",
};

type Target = { ownerId?: string; userIdentityId?: string };

/**
 * 钱包高级设置：把 Tutumaver 的「固定收支规则」与「重新开档」以独立设置页形式挂到本仓库。
 * 不改动聊天室的钱包面板/美化，仅在设置里新增一个自包含页面；账户切换沿用 wallet-storage
 * 的身份命名空间（无账户时仍走本地原来的单钱包键）。
 */
export function WalletAdvancedSettings({ onNotice }: { onNotice?: (msg: string) => void }) {
  const [characters, setCharacters] = useState<{ id: string; name: string }[]>([]);
  const [selected, setSelected] = useState("");
  const [wallet, setWallet] = useState<WalletState>(() => loadWalletState());
  const [busySettle, setBusySettle] = useState(false);

  const target: Target = selected
    ? { ownerId: selected }
    : (resolveUserIdentity()?.id ? { userIdentityId: resolveUserIdentity()!.id } : {});

  function readWallet(): WalletState {
    return loadWalletState(target.ownerId, target.userIdentityId);
  }

  useEffect(() => {
    setCharacters(loadCharacters().map(c => ({ id: c.id, name: c.name })));
    const sync = () => setWallet(readWallet());
    window.addEventListener(WALLET_UPDATED_EVENT, sync);
    return () => window.removeEventListener(WALLET_UPDATED_EVENT, sync);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setWallet(readWallet());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);

  function update(partial: Partial<WalletState>) {
    const next = saveWalletState({ ...readWallet(), ...partial }, target.ownerId, target.userIdentityId);
    setWallet(next);
  }

  function setFixedRules(rules: NonNullable<WalletState["fixedRules"]>) {
    const current = readWallet();
    const debts = { ...current.fixedDebtBalances };
    for (const r of rules) {
      const old = current.fixedRules?.find(v => v.id === r.id);
      if (r.kind === "debt" && r.debtTarget === "loan" && (!old || old.principal !== r.principal)) {
        debts[r.id] = r.principal || 0;
      }
    }
    const next = saveWalletState({ ...current, fixedRules: rules, fixedDebtBalances: debts }, target.ownerId, target.userIdentityId);
    setWallet(next);
  }

  async function settleNow() {
    setBusySettle(true);
    try {
      const next = settleWalletFixedRules(target.ownerId, target.userIdentityId);
      setWallet(next);
      onNotice?.("已按固定收支规则补记到期项目");
    } catch (e) {
      onNotice?.(e instanceof Error ? e.message : "结算失败");
    } finally {
      setBusySettle(false);
    }
  }

  return (
    <PageShell title="钱包高级设置">
      <div style={{ display: "grid", gap: 18 }}>
        <label style={{ display: "grid", gap: 6 }}>
          <span style={{ fontSize: 12, opacity: 0.7 }}>设置账户</span>
          <select className="ui-input" value={selected} onChange={e => setSelected(e.target.value)}>
            <option value="">我自己的账户</option>
            {characters.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>

        <div style={{ display: "grid", gap: 8 }}>
          <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
            <span style={{ opacity: 0.7 }}>默认结算币种</span>
            <select className="ui-input" value={wallet.primaryCurrency || "CNY"} onChange={e => {
              const currency = e.target.value as WalletCurrency;
              update({
                primaryCurrency: currency,
                commonCurrencies: wallet.commonCurrencies?.filter(c => c !== currency),
                cards: wallet.cards.map(card => Object.values(BANKS).includes(card.bankLabel) ? { ...card, bankLabel: BANKS[currency] || card.bankLabel } : card),
              });
            }}>
              {Object.entries(CURRENCY_NAMES).map(([code, name]) => <option key={code} value={code}>{name} · {code}</option>)}
            </select>
          </label>
          <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
            <span style={{ opacity: 0.7 }}>总资产显示币种</span>
            <select className="ui-input" value={wallet.displayCurrency || "CNY"} onChange={e => update({ displayCurrency: e.target.value as WalletCurrency })}>
              {Object.entries(CURRENCY_NAMES).map(([code, name]) => <option key={code} value={code}>{name} · {code}</option>)}
            </select>
          </label>
          <label style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12 }}>
            <span>收到外币自动换成默认币种</span>
            <input type="checkbox" checked={Boolean(wallet.autoConvertReceived)} onChange={e => update({ autoConvertReceived: e.target.checked })} />
          </label>
          <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
            <span style={{ opacity: 0.7 }}>经济情况（可模糊填写）</span>
            <input className="ui-input" value={wallet.wealthLevel || ""} onChange={e => update({ wealthLevel: e.target.value })} placeholder="例如：收入稳定，花钱谨慎" />
          </label>
          <label style={{ display: "grid", gap: 5, fontSize: 12 }}>
            <span style={{ opacity: 0.7 }}>收入来源（可模糊填写）</span>
            <input className="ui-input" value={wallet.incomeSources || ""} onChange={e => update({ incomeSources: e.target.value })} placeholder="例如：工作收入、家人偶尔补贴" />
          </label>
        </div>

        <WalletFixedRuleEditor wallet={wallet} onChange={setFixedRules} />

        <button type="button" className="rb-btn" disabled={busySettle} onClick={settleNow}>
          {busySettle ? "正在结算…" : "按固定规则补记到期项目"}
        </button>

        <div style={{ borderTop: "1px solid var(--wallet-border, #ddd)", paddingTop: 14 }}>
          <p style={{ fontSize: 11, opacity: 0.7, margin: "0 0 10px" }}>
            重新开档会按当前人设与财务配置重建账本；币种、银行卡和固定规则保留。当前余额约 {formatCurrencyAmount(wallet.balance, wallet.primaryCurrency || "CNY")}。
          </p>
          <WalletResetControl
            ownerId={target.ownerId}
            name={selected ? (characters.find(c => c.id === selected)?.name || "角色") : "当前用户"}
            onReset={() => setWallet(readWallet())}
          />
        </div>
      </div>
    </PageShell>
  );
}
