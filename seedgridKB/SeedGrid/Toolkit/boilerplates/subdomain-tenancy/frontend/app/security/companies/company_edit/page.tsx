"use client";

import {
  SgButton,
  SgCard,
  SgGrid,
  SgInputCNPJ,
  SgInputCPF,
  SgInputEmail,
  SgInputPhone,
  SgInputPostalCode,
  SgInputText,
  SgSkeleton,
  SgStack,
  toast,
} from "@seedgrid/fe-components";
import { ArrowLeft, Save } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";

import { Shell } from "../../../components/Shell";
import { CityPicker } from "../../../components/CityPicker";
import { StatusBadge } from "../../../components/StatusBadge";
import { useAdminAccess } from "../../../components/AdminAccessProvider";
import { useDirty } from "@/lib/use-dirty";
import { ADMIN_PERMISSIONS } from "@/lib/admin-permissions";
import { createCitySearch, type CityFetcher } from "@/lib/cities";
import {
  COMPANY_ACCESS_MODE_LABELS,
  EMPTY_COMPANY_FORM,
  companyErrorFromThrown,
  formFromEntry,
  validateCompanyForm,
  type CompanyAccessMode,
  type CompanyEntry,
  type CompanyForm,
} from "@/lib/companies";
import {
  applyLookupPatch,
  companyPatchFromPublicaCnpj,
  companyPatchFromViaCep,
  dropStaleCity,
  matchCityByName,
  type ViaCepData,
} from "@/lib/company-lookup";
import { adminProxyClient, extractApiErrorMessage } from "@/lib/core";
import { COMPANY_ALREADY_EXISTS_MESSAGE, checkCompanyDocumentExists } from "@/lib/company-document";

// Cidade vinda da consulta (CNPJ/CEP) é casada com a lista da cities; uma instância para a tela toda (a lista da UF fica em cache).
const cityFetcher: CityFetcher = (path) => adminProxyClient.get(path);
const searchCities = createCitySearch(cityFetcher);

export default function CompanyEditPage() {
  return (
    <Suspense fallback={<SgSkeleton borderRadius={16} height={420} shape="rectangle" />}>
      <CompanyEditPageContent />
    </Suspense>
  );
}

function CompanyEditPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const companyPublicId = searchParams.get("publicId");
  const isEditing = Boolean(companyPublicId);

  const { hasPermission, loading: accessLoading } = useAdminAccess();
  const canCreateCompanies = hasPermission(ADMIN_PERMISSIONS.companiesCreate);
  const canEditCompanies = hasPermission(ADMIN_PERMISSIONS.companiesEdit);
  const canAccessPage = isEditing ? canEditCompanies : canCreateCompanies;

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  // Erro de gravacao fica fixo na tela (o toast some sozinho).
  const [saveError, setSaveError] = useState<string | null>(null);
  // Texto digitado no campo Cidade sem escolher da lista: o Salvar recusa (so a cidade escolhida e gravada).
  const [cityText, setCityText] = useState("");
  // "Empresa ja cadastrada." junto ao CNPJ (consulta no onExit; so avisa, nao bloqueia o Salvar).
  const [documentExists, setDocumentExists] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [form, setForm] = useState<CompanyForm>(EMPTY_COMPANY_FORM);
  // Corrida consulta x cidade: `cityEdits` conta as escolhas/edicoes de cidade e UF da pessoa; `lookupStamp` guarda esse contador
  // no instante em que ela digitou o CNPJ/CEP. Resposta com carimbo velho nao troca cidade nem UF (ver dropStaleCity).
  const cityEdits = useRef(0);
  const lookupStamp = useRef(0);
  // Estado de acesso e situacao so' aparecem (nao se editam aqui): accessMode e do billing/plataforma,
  // active muda pelo botao Inativar/Reativar da lista.
  const [accessMode, setAccessMode] = useState<CompanyAccessMode | null>(null);
  const [active, setActive] = useState<boolean | null>(null);

  function setField<K extends keyof CompanyForm>(key: K, value: CompanyForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  // Ao sair do campo CNPJ: ja existe empresa com este documento? (na edicao, a propria empresa nao conta)
  async function checkDocument() {
    setDocumentExists(
      await checkCompanyDocumentExists((path) => adminProxyClient.get(path), form.cpfCnpj, companyPublicId),
    );
  }

  // FE-39: a consulta (CNPJ ou CEP) só preenche o que veio; depois tenta escolher a cidade da lista (FK).
  async function applyLookup(received: ReturnType<typeof companyPatchFromViaCep>) {
    const patch = dropStaleCity(received, lookupStamp.current, cityEdits.current);
    setForm((current) => applyLookupPatch(current, patch));
    if (!patch.addrCity || !patch.addrState) {
      return;
    }
    try {
      const city = matchCityByName(await searchCities(patch.addrState, patch.addrCity), patch.addrCity);
      if (city) {
        setForm((current) =>
          current.addrState === patch.addrState && current.addrCity === patch.addrCity
            ? { ...current, cityId: city.id, cityName: city.label }
            : current,
        );
      }
    } catch {
      // Sem a lista de cidades (permissão ou rede), fica o texto e a dica "Escolha a cidade".
    }
  }

  useEffect(() => {
    if (accessLoading) {
      return;
    }
    if (!canAccessPage) {
      setLoading(false);
      return;
    }
    if (!isEditing || !companyPublicId) {
      setForm(EMPTY_COMPANY_FORM);
      setLoading(false);
      return;
    }

    let cancelled = false;

    async function loadCompany() {
      setLoading(true);
      setStatusMessage(null);
      try {
        const company = await adminProxyClient.get<CompanyEntry>(`/api/security/companies/${companyPublicId}`);
        if (!cancelled) {
          setForm(formFromEntry(company));
          setAccessMode(company.accessMode);
          setActive(company.active);
        }
      } catch (error) {
        if (!cancelled) {
          setStatusMessage(companyErrorFromThrown(error, extractApiErrorMessage, "Falha ao carregar empresa."));
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadCompany();

    return () => {
      cancelled = true;
    };
  }, [accessLoading, canAccessPage, isEditing, companyPublicId]);

  // Salvar: criacao so com o obrigatorio valido; edicao so depois de alterar (P194.T2).
  const dirty = useDirty(form, !loading);
  const saveReady = validateCompanyForm(form, cityText) === null && (!isEditing || dirty);

  async function submitCompany() {
    const validationError = validateCompanyForm(form, cityText);
    if (validationError) {
      toast.error(validationError);
      return;
    }

    setSubmitting(true);
    setSaveError(null);
    try {
      if (isEditing) {
        await adminProxyClient.put(`/api/security/companies/${companyPublicId}`, { body: form });
      } else {
        await adminProxyClient.post("/api/security/companies", { body: form });
      }
      router.push(`/security/companies/company_list?saved=${isEditing ? "updated" : "created"}`);
      router.refresh();
    } catch (error) {
      // COMPANY_QUOTA_EXCEEDED (402) ao criar, COMPANY_DOCUMENT_INVALID (400) etc.
      const message = companyErrorFromThrown(error, extractApiErrorMessage, "Falha ao salvar empresa.");
      setSaveError(message);
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  }

  if (!accessLoading && !canAccessPage) {
    return (
      <Shell eyebrow="Seguranca" title="Empresas" description="Acesso controlado por permissao.">
        <SgCard cardStyle="outlined" title="Sem permissao">
          <StatusBadge
            severity="warning"
            value={
              isEditing
                ? "Voce nao possui permissao para editar empresas."
                : "Voce nao possui permissao para criar empresas."
            }
          />
        </SgCard>
      </Shell>
    );
  }

  return (
    <Shell
      eyebrow="Seguranca"
      title={isEditing ? "Editar empresa" : "Nova empresa"}
      description={
        isEditing
          ? "Ajuste os dados da empresa. Para inativar ou reativar, use a lista."
          : "Cadastre uma nova empresa na conta. O limite depende do seu plano."
      }
    >
      <SgCard
        cardStyle="outlined"
        title="Dados da empresa"
        description="Identificacao, endereco e representante legal."
      >
        <SgStack gap={12}>
          <SgButton
            appearance="ghost"
            label="Voltar para lista"
            leftIcon={<ArrowLeft size={16} />}
            onClick={() => router.push("/security/companies/company_list")}
            severity="secondary"
          />

          {statusMessage ? <StatusBadge severity="info" value={statusMessage} /> : null}

          {loading ? (
            <SgSkeleton borderRadius={16} height={420} shape="rectangle" />
          ) : (
            <SgStack gap={16}>
              {isEditing && accessMode && active !== null ? (
                <SgStack direction="row" gap={8} wrap>
                  <StatusBadge
                    severity={active ? "success" : "danger"}
                    value={active ? "ATIVA" : "INATIVA"}
                  />
                  <StatusBadge
                    severity={accessMode === "ACTIVE" ? "success" : accessMode === "READ_ONLY" ? "warning" : "danger"}
                    value={`Estado: ${COMPANY_ACCESS_MODE_LABELS[accessMode]}`}
                  />
                </SgStack>
              ) : null}

              {/* FE-39: empresa é sempre pessoa jurídica, sem escolha de tipo; documento, CEP, telefone e e-mail com componente próprio. */}
              <SgInputCNPJ
                id="company-cnpj"
                label="CNPJ"
                required
                validateWithPublicaCnpj
                publicaCnpjErrorMessage="CNPJ não encontrado na base pública. Confira o número ou preencha os dados à mão."
                onPublicaCnpjResult={(data) => applyLookup(companyPatchFromPublicaCnpj(data))}
                inputProps={{ value: form.cpfCnpj }}
                onChange={(value) => {
                  setField("cpfCnpj", value);
                  lookupStamp.current = cityEdits.current;
                  setDocumentExists(false);
                }}
                onExit={() => checkDocument()}
              />
              {documentExists ? <StatusBadge severity="warning" value={COMPANY_ALREADY_EXISTS_MESSAGE} /> : null}
              <SgInputText
                id="company-corporate-name"
                label="Razão social"
                inputProps={{ value: form.corporateName }}
                onChange={(value) => setField("corporateName", value)}
              />
              <SgInputText
                id="company-trade-name"
                label="Nome fantasia"
                inputProps={{ value: form.tradeName }}
                onChange={(value) => setField("tradeName", value)}
              />

              <SgGrid minItemWidth={180} gap={12}>
                <SgInputPostalCode
                  id="company-postal-code"
                  label="CEP"
                  validateWithViaCep
                  viaCepErrorMessage="CEP não encontrado."
                  onViaCepResult={(data: ViaCepData) => applyLookup(companyPatchFromViaCep(data))}
                  inputProps={{ value: form.addrPostalCode }}
                  onChange={(value) => {
                    setField("addrPostalCode", value);
                    lookupStamp.current = cityEdits.current;
                  }}
                />
                <SgInputText
                  id="company-street"
                  label="Logradouro"
                  inputProps={{ value: form.addrStreet }}
                  onChange={(value) => setField("addrStreet", value)}
                />
                <SgInputText
                  id="company-number"
                  label="Número"
                  inputProps={{ value: form.addrNumber }}
                  onChange={(value) => setField("addrNumber", value)}
                />
              </SgGrid>
              <SgGrid minItemWidth={180} gap={12}>
                <SgInputText
                  id="company-complement"
                  label="Complemento"
                  inputProps={{ value: form.addrComplement }}
                  onChange={(value) => setField("addrComplement", value)}
                />
                <SgInputText
                  id="company-district"
                  label="Bairro"
                  inputProps={{ value: form.addrDistrict }}
                  onChange={(value) => setField("addrDistrict", value)}
                />
              </SgGrid>
              <CityPicker
                idPrefix="company"
                uf={form.addrState}
                cityId={form.cityId}
                cityName={form.cityName}
                legacyCityText={form.addrCity}
                onUfChange={(uf) => {
                  cityEdits.current += 1;
                  setForm((current) => ({ ...current, addrState: uf, cityId: null, cityName: "", addrCity: "" }));
                }}
                onTextChange={setCityText}
                onCityChange={(city) => {
                  cityEdits.current += 1;
                  setForm((current) => ({
                    ...current,
                    cityId: city?.id ?? null,
                    cityName: city?.name ?? "",
                    addrCity: city ? city.name : current.addrCity,
                  }));
                }}
              />
              <SgInputPhone
                id="company-address-phone"
                label="Telefone"
                inputProps={{ value: form.addrPhone }}
                onChange={(value) => setField("addrPhone", value)}
              />

              <SgGrid minItemWidth={180} gap={12}>
                <SgInputText
                  id="company-rep-first-name"
                  label="Representante: nome"
                  inputProps={{ value: form.repFirstName }}
                  onChange={(value) => setField("repFirstName", value)}
                />
                <SgInputText
                  id="company-rep-last-name"
                  label="Representante: sobrenome"
                  inputProps={{ value: form.repLastName }}
                  onChange={(value) => setField("repLastName", value)}
                />
                <SgInputCPF
                  id="company-rep-cpf"
                  label="Representante: CPF"
                  inputProps={{ value: form.repCpf }}
                  onChange={(value) => setField("repCpf", value)}
                />
              </SgGrid>
              <SgGrid minItemWidth={180} gap={12}>
                <SgInputPhone
                  id="company-rep-phone"
                  label="Representante: telefone"
                  inputProps={{ value: form.repPhone }}
                  onChange={(value) => setField("repPhone", value)}
                />
                <SgInputPhone
                  id="company-rep-whatsapp"
                  label="Representante: WhatsApp"
                  inputProps={{ value: form.repWhatsapp }}
                  onChange={(value) => setField("repWhatsapp", value)}
                />
                <SgInputEmail
                  id="company-rep-email"
                  label="Representante: e-mail"
                  inputProps={{ value: form.repEmail }}
                  onChange={(value) => setField("repEmail", value)}
                />
              </SgGrid>

              {saveError ? <StatusBadge severity="danger" value={saveError} /> : null}

              <SgButton
                appearance="outline"
                label={submitting ? "Salvando..." : "Salvar"}
                leftIcon={<Save size={16} />}
                enabled={saveReady}
                onClick={() => submitCompany()}
                severity="secondary"
              />
            </SgStack>
          )}
        </SgStack>
      </SgCard>
    </Shell>
  );
}
