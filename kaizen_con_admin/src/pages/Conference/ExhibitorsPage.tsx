import React, { useState, useEffect, useMemo, useRef } from "react";
import Swal from "sweetalert2";
import PageMeta from "../../components/common/PageMeta";
import { AdminPageContainer } from "../../components/common/AdminPageContainer";
import { TablePagination } from "../../components/common/TablePagination";
import { TableLoader } from "../../components/common/DataLoader";
import RichTextEditor from "../../components/common/RichTextEditor";
import { stripDescriptionHtml } from "../../utils/formatDescription";
import {
  BASE_URL,
  getExhibitorCompanies,
  saveExhibitorCompany,
  deleteExhibitorCompany,
} from "../../api/ApiPath";

export type ExhibitorType = "Solitaire" | "Platinum" | "Golden" | "Silver" | "AI & Health-med Startup";

export interface ExhibitorCompany {
  id: number;
  logo: string | null;
  company_name: string;
  website_link: string;
  description: string;
  type: ExhibitorType | string;
  rank?: number | null;
}

const TYPE_OPTIONS: { value: ExhibitorType; label: string; badge: string }[] = [
  { value: "Solitaire", label: "Solitaire", badge: "bg-sky-50 text-sky-700 border-sky-200" },
  { value: "Platinum", label: "Platinum", badge: "bg-slate-100 text-slate-700 border-slate-300" },
  { value: "Golden", label: "Golden", badge: "bg-amber-50 text-amber-700 border-amber-300" },
  { value: "Silver", label: "Silver", badge: "bg-gray-50 text-gray-600 border-gray-300" },
  { value: "AI & Health-med Startup", label: "AI & Health-med Startup", badge: "bg-teal-50 text-teal-700 border-teal-200" },
];

const LEGACY_TYPE_MAP: Record<string, ExhibitorType> = {
  first: "Solitaire",
  solitaire: "Solitaire",
  second: "Platinum",
  platinum: "Platinum",
  third: "Golden",
  golden: "Golden",
  gold: "Golden",
  fourth: "Silver",
  silver: "Silver",
  "ai & health-med startup": "AI & Health-med Startup",
};

const normalizeExhibitorType = (rawType: string | null | undefined): ExhibitorType | "" => {
  const key = String(rawType || "").trim().toLowerCase();
  return LEGACY_TYPE_MAP[key] ?? "";
};

const getTypeMeta = (type: string | null | undefined) => {
  const normalized = normalizeExhibitorType(type);
  return (
    TYPE_OPTIONS.find((t) => t.value === normalized) ?? {
      value: (type || "") as ExhibitorType,
      label: type || "—",
      badge: "bg-gray-50 text-gray-600 border-gray-200",
    }
  );
};

const tierOrder = (type: string | null | undefined) => {
  const index = TYPE_OPTIONS.findIndex((t) => t.value === normalizeExhibitorType(type));
  return index === -1 ? TYPE_OPTIONS.length : index;
};

/** Rank 1 first, unranked last; ties fall back to tier, then name (same as the website). */
const compareByRank = (a: ExhibitorCompany, b: ExhibitorCompany) => {
  const rankA = a.rank ?? Number.MAX_SAFE_INTEGER;
  const rankB = b.rank ?? Number.MAX_SAFE_INTEGER;
  return (
    rankA - rankB ||
    tierOrder(a.type) - tierOrder(b.type) ||
    (a.company_name || "").localeCompare(b.company_name || "")
  );
};

const getFullImageUrl = (path: string | null | undefined) => {
  if (!path) return null;
  if (/^(https?:|blob:|data:)/.test(path)) return path;
  const cleanBase = BASE_URL.replace(/\/+$/, "");
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  return `${cleanBase}${cleanPath}`;
};

const errorMessage = (err: unknown) => (err instanceof Error ? err.message : "");

const normalizeUrl = (url: string) => {
  const trimmed = url.trim();
  if (!trimmed) return "";
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
};

const swalClasses = {
  popup: "rounded-2xl shadow-2xl dark:bg-gray-900 dark:text-white border border-gray-100 dark:border-gray-800",
  title: "font-bold text-gray-900 dark:text-white text-lg",
  htmlContainer: "text-xs text-gray-500 dark:text-gray-400",
  confirmButton: "px-4 py-2 text-xs font-semibold rounded-lg shadow-sm cursor-pointer",
  cancelButton: "px-4 py-2 text-xs font-semibold rounded-lg shadow-sm cursor-pointer",
};

export default function ExhibitorsPage() {
  const [companies, setCompanies] = useState<ExhibitorCompany[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"" | ExhibitorType>("");

  // Modal / form state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCompany, setEditingCompany] = useState<ExhibitorCompany | null>(null);
  const [companyName, setCompanyName] = useState("");
  const [websiteLink, setWebsiteLink] = useState("");
  const [description, setDescription] = useState("");
  const [type, setType] = useState<ExhibitorType>("Solitaire");
  const [rank, setRank] = useState("");
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // GET /api/exibutor_company
  const fetchCompanies = async (quiet = false) => {
    if (!quiet) setLoading(true);
    setError(null);
    try {
      const data = await getExhibitorCompanies();
      const list = Array.isArray(data?.results) ? data.results : Array.isArray(data) ? data : [];
      setCompanies(list);
    } catch (err: unknown) {
      setError(errorMessage(err) || "Failed to load exhibitor companies.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCompanies();
  }, []);

  // Release object URLs created for local logo previews
  useEffect(() => {
    return () => {
      if (logoPreview?.startsWith("blob:")) URL.revokeObjectURL(logoPreview);
    };
  }, [logoPreview]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, typeFilter]);

  const filteredCompanies = useMemo(() => {
    const q = search.trim().toLowerCase();
    return companies.filter((c) => {
      if (typeFilter && normalizeExhibitorType(c.type) !== typeFilter) return false;
      if (!q) return true;
      return (
        (c.company_name || "").toLowerCase().includes(q) ||
        (c.website_link || "").toLowerCase().includes(q) ||
        stripDescriptionHtml(c.description).toLowerCase().includes(q)
      );
    }).sort(compareByRank);
  }, [companies, search, typeFilter]);

  const paginatedCompanies = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredCompanies.slice(start, start + pageSize);
  }, [filteredCompanies, currentPage, pageSize]);

  const resetForm = () => {
    setEditingCompany(null);
    setCompanyName("");
    setWebsiteLink("");
    setDescription("");
    setType("Solitaire");
    setRank("");
    setLogoFile(null);
    setLogoPreview(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleOpenAddModal = () => {
    resetForm();
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (company: ExhibitorCompany) => {
    resetForm();
    setEditingCompany(company);
    setCompanyName(company.company_name || "");
    setWebsiteLink(company.website_link || "");
    // Older descriptions are plain text; keep their line breaks in the rich-text editor
    setDescription((company.description || "").replace(/\r?\n/g, "<br>"));
    setType(normalizeExhibitorType(company.type) || "Solitaire");
    setRank(company.rank != null ? String(company.rank) : "");
    setLogoPreview(getFullImageUrl(company.logo));
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    if (isSubmitting) return;
    setIsModalOpen(false);
    resetForm();
  };

  const handleLogoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      Swal.fire({
        icon: "warning",
        title: "Invalid File",
        text: "Please choose an image file (PNG, JPG, WEBP or SVG).",
        confirmButtonColor: "#AA2D7B",
      });
      e.target.value = "";
      return;
    }
    setLogoFile(file);
    setLogoPreview(URL.createObjectURL(file));
  };

  // POST /api/exibutor_company (create when no id, update when id present)
  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!companyName.trim()) {
      Swal.fire({
        icon: "warning",
        title: "Company Name Required",
        text: "Please enter the exhibitor company name.",
        confirmButtonColor: "#AA2D7B",
      });
      return;
    }

    const rankText = rank.trim();
    if (rankText && !/^0*[1-9]\d*$/.test(rankText)) {
      Swal.fire({
        icon: "warning",
        title: "Invalid Rank",
        text: "Rank must be a whole number, 1 or higher. Leave it empty for no rank.",
        confirmButtonColor: "#AA2D7B",
      });
      return;
    }
    // Send an empty rank only when an existing one is being cleared
    const rankValue = rankText ? Number(rankText) : editingCompany?.rank != null ? "" : undefined;

    setIsSubmitting(true);
    try {
      const res = await saveExhibitorCompany({
        id: editingCompany?.id ?? null,
        company_name: companyName.trim(),
        website_link: normalizeUrl(websiteLink),
        description: description.trim(),
        type,
        rank: rankValue,
        logo: logoFile,
      });

      if (res && (res.code === 200 || res.code === 201 || res.results)) {
        const name = companyName.trim();
        setIsModalOpen(false);
        resetForm();
        await fetchCompanies(true);
        Swal.fire({
          icon: "success",
          title: editingCompany ? "Exhibitor Updated!" : "Exhibitor Added!",
          text: `"${name}" has been successfully ${editingCompany ? "updated" : "added"}.`,
          confirmButtonColor: "#AA2D7B",
          timer: 1800,
          showConfirmButton: false,
        });
      } else {
        throw new Error(res?.message || "Failed to save exhibitor company.");
      }
    } catch (err: unknown) {
      Swal.fire({
        icon: "error",
        title: "Failed to Save",
        text: errorMessage(err) || "An error occurred while saving the exhibitor.",
        confirmButtonColor: "#AA2D7B",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // DELETE /api/exibutor_company/{company_id}
  const handleDelete = async (company: ExhibitorCompany) => {
    const result = await Swal.fire({
      title: "Delete Exhibitor?",
      text: `Are you sure you want to delete "${company.company_name}"? This action cannot be undone.`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#AA2D7B",
      cancelButtonColor: "#6B7280",
      confirmButtonText: "Yes, delete",
      cancelButtonText: "Cancel",
      reverseButtons: true,
      focusCancel: true,
      customClass: swalClasses,
    });
    if (!result.isConfirmed) return;

    setDeletingId(company.id);
    try {
      await deleteExhibitorCompany(company.id);
      setCompanies((prev) => prev.filter((c) => c.id !== company.id));
      Swal.fire({
        title: "Deleted!",
        text: `"${company.company_name}" has been removed.`,
        icon: "success",
        confirmButtonColor: "#AA2D7B",
        timer: 1600,
        showConfirmButton: false,
      });
    } catch (err: unknown) {
      Swal.fire({
        title: "Delete Failed",
        text: errorMessage(err) || "Failed to delete exhibitor company.",
        icon: "error",
        confirmButtonColor: "#AA2D7B",
      });
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <>
      <PageMeta
        title="Exhibitors | Kaizen Con 2027"
        description="Manage exhibitor companies for Kaizen Con"
      />

      <AdminPageContainer
        title="Exhibitor Companies"
        subtitle="Add, edit and remove exhibitor companies with their logo, website and category."
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search by company name, website or description..."
        actionButton={
          <div className="flex items-center gap-2">
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as "" | ExhibitorType)}
              className="px-3 py-2 text-xs border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-200 focus:outline-none focus:border-[#AA2D7B] cursor-pointer"
            >
              <option value="">All tiers</option>
              {TYPE_OPTIONS.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
            <button
              onClick={handleOpenAddModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#AA2D7B] hover:bg-[#D85A9A] rounded-lg shadow-xs transition-colors cursor-pointer whitespace-nowrap"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
              Add Exhibitor
            </button>
          </div>
        }
      >
        {error && !loading ? (
          <div className="text-center py-12 text-sm">
            <p className="text-rose-600 font-semibold mb-3">{error}</p>
            <button
              onClick={() => fetchCompanies()}
              className="px-4 py-1.5 text-xs font-semibold rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-100 cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-gray-200 dark:border-gray-800 text-gray-500 font-semibold uppercase tracking-wider text-[11px] bg-gray-50/50 dark:bg-gray-800/40">
                  <th className="py-3 px-4 text-center">Rank</th>
                  <th className="py-3 px-4">Logo</th>
                  <th className="py-3 px-4">Company Name</th>
                  <th className="py-3 px-4">Website</th>
                  <th className="py-3 px-4">Description</th>
                  <th className="py-3 px-4 text-center">Tier</th>
                  <th className="py-3 px-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {loading ? (
                  <TableLoader colSpan={7} text="Loading exhibitor companies..." />
                ) : paginatedCompanies.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-gray-500 text-sm">
                      {companies.length === 0 ? "No exhibitor companies yet." : "No exhibitors match your filters."}
                    </td>
                  </tr>
                ) : (
                  paginatedCompanies.map((company) => {
                    const logoUrl = getFullImageUrl(company.logo);
                    const typeMeta = getTypeMeta(company.type);
                    return (
                      <tr
                        key={company.id}
                        className="hover:bg-gray-50/80 dark:hover:bg-gray-800/40 transition-colors"
                      >
                        <td className="py-3 px-4 text-center font-bold text-gray-900 dark:text-gray-100">
                          {company.rank ?? <span className="font-normal text-gray-400">—</span>}
                        </td>
                        <td className="py-3 px-4">
                          <div className="w-12 h-12 rounded-lg border border-gray-200 dark:border-gray-700 bg-white flex items-center justify-center overflow-hidden">
                            {logoUrl ? (
                              <img src={logoUrl} alt={company.company_name} className="max-w-full max-h-full object-contain" />
                            ) : (
                              <span className="text-sm font-bold text-[#AA2D7B]">
                                {(company.company_name || "?").charAt(0).toUpperCase()}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-bold text-gray-900 dark:text-gray-100">
                          {company.company_name}
                        </td>
                        <td className="py-3 px-4 max-w-[220px] truncate">
                          {company.website_link ? (
                            <a
                              href={normalizeUrl(company.website_link)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[#AA2D7B] hover:underline"
                            >
                              {company.website_link}
                            </a>
                          ) : (
                            <span className="text-gray-400">—</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-gray-500 max-w-xs truncate" title={stripDescriptionHtml(company.description)}>
                          {stripDescriptionHtml(company.description) || "—"}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <span className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold border ${typeMeta.badge}`}>
                            {typeMeta.label}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-center whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5 justify-center">
                            <button
                              type="button"
                              onClick={() => handleOpenEditModal(company)}
                              className="p-1.5 text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-900/50 rounded-lg border border-blue-200 dark:border-blue-800 transition-colors cursor-pointer inline-flex items-center justify-center"
                              data-tooltip="Edit Exhibitor"
                            >
                              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                                <path d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                              </svg>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(company)}
                              disabled={deletingId === company.id}
                              className="p-1.5 text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 rounded-lg border border-rose-200 dark:border-rose-800 transition-colors cursor-pointer inline-flex items-center justify-center disabled:opacity-50 disabled:cursor-not-allowed"
                              data-tooltip="Delete Exhibitor"
                            >
                              {deletingId === company.id ? (
                                <span className="w-3.5 h-3.5 rounded-full border-2 border-rose-200 border-t-rose-600 animate-spin" />
                              ) : (
                                <svg className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                                  <path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                                  <line x1="10" y1="11" x2="10" y2="17" />
                                  <line x1="14" y1="11" x2="14" y2="17" />
                                </svg>
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>

            {!loading && filteredCompanies.length > 0 && (
              <TablePagination
                currentPage={currentPage}
                totalItems={filteredCompanies.length}
                pageSize={pageSize}
                onPageChange={setCurrentPage}
                onPageSizeChange={(newSize) => {
                  setPageSize(newSize);
                  setCurrentPage(1);
                }}
                itemName="exhibitors"
              />
            )}
          </div>
        )}
      </AdminPageContainer>

      {/* Add / Edit Exhibitor Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/50 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl shadow-2xl w-full max-w-lg max-h-[92vh] sm:max-h-[88vh] flex flex-col overflow-hidden animate-fadeIn my-auto">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-gray-200 dark:border-gray-800 bg-[#faedf5]/30 shrink-0">
              <h3 className="text-sm font-bold text-gray-900 dark:text-white">
                {editingCompany ? "Edit Exhibitor Company" : "Add Exhibitor Company"}
              </h3>
              <button onClick={handleCloseModal} className="text-gray-400 hover:text-gray-600 text-sm cursor-pointer">
                ✕
              </button>
            </div>

            <form onSubmit={handleSave} className="flex flex-col flex-1 min-h-0 overflow-hidden text-xs">
              <div className="p-4 sm:p-5 space-y-3.5 overflow-y-auto flex-1">
                {/* Logo */}
                <div className="flex items-center gap-4">
                  <div className="w-20 h-20 rounded-lg border border-dashed border-gray-300 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 flex items-center justify-center overflow-hidden shrink-0">
                    {logoPreview ? (
                      <img src={logoPreview} alt="Logo preview" className="max-w-full max-h-full object-contain" />
                    ) : (
                      <span className="text-[10px] text-gray-400">No logo</span>
                    )}
                  </div>
                  <div className="flex-1">
                    <label className="block font-semibold text-gray-700 dark:text-gray-300 mb-1">Company Logo</label>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleLogoChange}
                      className="block w-full text-xs text-gray-500 file:mr-3 file:py-1 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-[#AA2D7B] file:text-white hover:file:bg-[#D85A9A] cursor-pointer"
                    />
                    <p className="text-[10px] text-gray-400 mt-1">
                      PNG, JPG, WEBP or SVG.{editingCompany ? " Leave empty to keep the current logo." : ""}
                    </p>
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-gray-700 dark:text-gray-300 mb-1">Company Name *</label>
                  <input
                    type="text"
                    required
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="e.g. Robotic GI Surgery"
                    className="w-full px-3 py-2 border border-gray-200 dark:border-gray-700 dark:bg-gray-900 rounded-lg focus:outline-none focus:border-[#AA2D7B]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-gray-700 dark:text-gray-300 mb-1">Website Link</label>
                    <input
                      type="text"
                      value={websiteLink}
                      onChange={(e) => setWebsiteLink(e.target.value)}
                      placeholder="https://example.com"
                      className="w-full px-3 py-2 border border-gray-200 dark:border-gray-700 dark:bg-gray-900 rounded-lg focus:outline-none focus:border-[#AA2D7B]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-gray-700 dark:text-gray-300 mb-1">Sponsor Tier</label>
                    <select
                      value={type}
                      onChange={(e) => setType(e.target.value as ExhibitorType)}
                      className="w-full px-3 py-2 border border-gray-200 dark:border-gray-700 dark:bg-gray-900 rounded-lg focus:outline-none focus:border-[#AA2D7B] cursor-pointer"
                    >
                      {TYPE_OPTIONS.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label htmlFor="exhibitor-rank" className="block font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Rank
                  </label>
                  <input
                    id="exhibitor-rank"
                    type="number"
                    min={1}
                    step={1}
                    value={rank}
                    onChange={(e) => setRank(e.target.value)}
                    placeholder="e.g. 1"
                    className="w-full px-3 py-2 border border-gray-200 dark:border-gray-700 dark:bg-gray-900 rounded-lg focus:outline-none focus:border-[#AA2D7B]"
                  />
                  <p className="text-[10px] text-gray-400 mt-1">
                    Display order: 1 is shown first. Companies without a rank come last.
                  </p>
                </div>

                <div>
                  <label className="block font-semibold text-gray-700 dark:text-gray-300 mb-1">Description</label>
                  <RichTextEditor
                    value={description}
                    onChange={setDescription}
                    placeholder="Short description of the company and what it will exhibit..."
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 px-5 py-3 border-t border-gray-200 dark:border-gray-800 shrink-0 bg-gray-50/80 dark:bg-gray-800/80">
                <button
                  type="button"
                  onClick={handleCloseModal}
                  disabled={isSubmitting}
                  className="px-3.5 py-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-100 cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-1.5 rounded-lg bg-[#AA2D7B] hover:bg-[#D85A9A] text-white font-semibold transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed inline-flex items-center gap-2"
                >
                  {isSubmitting && (
                    <span className="w-3 h-3 rounded-full border-2 border-white/40 border-t-white animate-spin" />
                  )}
                  {editingCompany ? "Save Changes" : "Add Exhibitor"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
