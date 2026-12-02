from app.api.job_meta import enrich_job_response_fields, execution_meta_from_tags


def test_enrich_from_dict_tags():
    extra = enrich_job_response_fields(
        {
            "labels": ["qaoa"],
            "shots": 2048,
            "circuit_depth": 14,
            "n_two_qubit_gates": 6,
            "initial_layout": [0, 1, 2],
        }
    )
    assert extra["shots"] == 2048
    assert extra["circuit_depth"] == 14
    assert extra["n_two_qubit_gates"] == 6
    assert extra["initial_layout"] == [0, 1, 2]
    assert extra["job_labels"] == ["qaoa"]


def test_enrich_from_list_tags():
    extra = enrich_job_response_fields(["bench", "nightly"])
    assert extra["job_labels"] == ["bench", "nightly"]
    assert execution_meta_from_tags(["x"])["labels"] == ["x"]